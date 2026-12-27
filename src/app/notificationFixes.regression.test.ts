import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HydrationDayLog } from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { DEFAULT_DEVICE_SETTINGS } from '../firebase/typesAndDefaults';
import { buildExactAlarms } from './buildExactAlarms';
import { checkHabitReminders, checkLiveBlockReminders } from './reminderCheckers/blockTaskHabitCheckers';
import type { UseRemindersEffectParams } from './reminderCheckers/types';
import { hasFiredInSession, markFiredInSession } from './alarmOccurrenceGuard';
import { applyRemoteAlertConfirmation, shouldSuppressRemoteHabitOnAndroid } from './remoteAlertSignals';
import { persistQuickAction } from './androidQuickActionHelpers';
import type { UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';
import { useHydrationHandlers } from './useHydrationHandlers';
import { buildAndroidLiveStatusPayload, buildLiveStatusDedupKey } from './liveStatusPayload';
import { waterAlertOpId } from '../engines/hydration/hydrationDays';
import { habit, input, sunBlock } from './exactAlarmTestFixtures';

vi.mock('react', () => ({
  useCallback: <T,>(fn: T) => fn,
  useEffect: () => undefined,
  useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, () => undefined],
  useRef: (current: unknown) => ({ current }),
  useMemo: (fn: () => unknown) => fn(),
}));
vi.mock('../engines/trueClock', () => ({ trueNowMs: () => Date.UTC(2026, 0, 1, 0, 0, 0) }));
vi.mock('../engines/audioEngine', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  stopContinuousAlert: vi.fn(),
  classifyTaskSound: () => 'general',
}));
vi.mock('../utils/deviceHelpers', () => ({ stopNativeAlerts: vi.fn() }));
vi.mock('../services/spircClient', () => ({ sendEntity: vi.fn() }));

const JAVA_DIR = path.resolve(process.cwd(), 'native/android-webkit/app/src/main/java/app/dayrhythm/mobile');
const readJava = (name: string) => fs.readFileSync(path.join(JAVA_DIR, name), 'utf8');

function setupStorage() {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const makeStore = (m: Map<string, string>) => ({
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
  });
  vi.stubGlobal('localStorage', makeStore(local));
  vi.stubGlobal('window', {
    localStorage: makeStore(local),
    sessionStorage: makeStore(session),
    dispatchEvent: vi.fn(),
  });
}

function setupHydration(cupsLogged = 0, dateKey = '2026-12-15') {
  const historyRef = {
    current: Array.from({ length: 7 }, (_, i): HydrationDayLog => ({
      dateKey: i === 6 ? dateKey : `2026-12-${String(9 + i).padStart(2, '0')}`,
      labelAr: 'اليوم',
      cupsLogged: i === 6 ? cupsLogged : 0,
      targetCups: 8,
      slots: Array.from({ length: 8 }, (_, s) => i === 6 && s < cupsLogged),
    })),
  };
  const emitCrossDeviceSync = vi.fn();
  const { handleLogWaterCup } = useHydrationHandlers({
    activeTimeZone: 'UTC',
    targetCups: 8,
    deviceSettings: DEFAULT_DEVICE_SETTINGS,
    lifeProfile: DEFAULT_LIFE_PROFILE,
    hydrationHistoryRef: historyRef,
    localWriteLockUntilRef: { current: 0 },
    lastServerFieldsRef: { current: {} },
    clientIdRef: { current: 'client-test' },
    persistentAlertRef: { current: null },
    handleLogWaterCupRef: { current: () => undefined },
    setHydrationHistory: vi.fn(),
    setActiveAudioAlert: vi.fn(),
    setPersistentAlert: vi.fn(),
    setAlarmRinging: vi.fn(),
    pushToTasksVaultImmediately: vi.fn(async () => undefined),
    pushFullCloudBackupImmediately: vi.fn(async () => true),
    emitCrossDeviceSync,
  });
  return { historyRef, emitCrossDeviceSync, handleLogWaterCup };
}

beforeEach(() => {
  setupStorage();
});

describe('Bug 1 — Live Alert countdown timer contract', () => {
  it('populates numeric shortCriticalText countdown in LiveAlertCapsule and ticks 1s in LiveCountdownTicker', () => {
    const capsule = readJava('LiveAlertCapsule.java');
    const ticker = readJava('LiveCountdownTicker.java');
    const text = readJava('LiveStatusText.java');

    expect(text).toContain('static String formatLivePillCountdown(long remainingMs)');
    expect(capsule).toContain('compactPill = formatLivePillCountdown(remainingMs);');
    expect(capsule).toContain('compactPill = focus.paused() ? "متوقف" : formatLivePillCountdown(focusRemMs);');
    expect(capsule).not.toContain('compactPill = "";');
    expect(capsule).toContain('.setUsesChronometer(false)');
    expect(ticker).toContain('capsuleRemMs < 36_000_000L');
    expect(ticker).toContain('1L + (capsuleRemMs - 1L) % 1000L');
  });

  it('preserves live & schedule targetEpochMs in Android live status payload', () => {
    const payload = buildAndroidLiveStatusPayload({
      emoji: '🕌', title: 'أذان العصر', countdown: '09:30', statusLabel: 'موعد · 3:15 م',
      kind: 'prayer', targetEpochMs: 1_765_800_000_000, liveAlertsEnabled: true,
      liveAlertsLeadMinutes: 10, liveAlertsAlwaysOn: false, liveAlertsShowCharging: true,
      persistentCountdownNotif: true, description: '', clockLabel: '3:15 م',
      nextUpSummary: '', hydrationProgress: '', scheduleEmoji: '🕌', scheduleTitle: 'أذان العصر',
      scheduleStatusLabel: 'موعد · 3:15 م', scheduleDescription: '', scheduleClockLabel: '3:15 م',
      scheduleTargetEpochMs: 1_765_800_000_000, scheduleNextUpSummary: '', focusSession: null,
    });
    expect(payload.targetEpochMs).toBe(1_765_800_000_000);
    expect(buildLiveStatusDedupKey(payload)).toContain('1765800000000');
  });
});

describe('Bug 2 — Habit notification deduplication', () => {
  it('emits each habit once even with duplicate habit entries and habit_* blocks in liveBlocks', () => {
    const h = { ...habit, id: 'h_walk', fixedTime24: '09:00' };
    const habitBlock = { ...sunBlock, id: 'habit_h_walk', startMin: 540, categoryAr: '🏃 مشي' };
    const alarms = buildExactAlarms(input({ habits: [h, { ...h }], liveBlocks: [habitBlock] }));
    const walkAlarms = alarms.filter((a) => a.id.includes('h_walk') || a.habitId === 'h_walk');
    expect(walkAlarms).toHaveLength(1);
    expect(walkAlarms[0].kind).toBe('habit');
  });

  it('skips habit_* blocks in checkLiveBlockReminders and deduplicates duplicate habits in checkHabitReminders', () => {
    const h = { ...habit, id: 'h_read', fixedTime24: '09:00' };
    const triggerTaskAlert = vi.fn(() => true);
    const params = {
      activeTimeZone: 'UTC', nowTickMin: 540, waterRemindersEnabled: false,
      dailyRhythmPlan: input().dailyRhythmPlan, hydrationToday: undefined,
      travelState: input().travelState, lowEnergyActive: false, prayers: input().prayers, medications: [],
      liveBlocks: [{ ...sunBlock, id: 'habit_h_read', startMin: 540, categoryAr: '📖 قراءة' }],
      habits: [h, { ...h }], lifeProfile: input().lifeProfile, includePrayerAnchors: true,
      activeSanctuary: { type: 'none', labelAr: '', vibrateOnly: false }, quietMode: 'normal',
      firedReminderKeysRef: { current: new Set<string>() }, acknowledgedBlockIdsRef: { current: new Set<string>() },
      triggerTaskAlert, handleLogWaterCup: vi.fn(), handleAcknowledgeAudioAlert: vi.fn(),
    } as unknown as UseRemindersEffectParams;
    const ctx = { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true };

    checkLiveBlockReminders(params, ctx);
    expect(triggerTaskAlert).not.toHaveBeenCalled();

    checkHabitReminders(params, ctx);
    expect(triggerTaskAlert).toHaveBeenCalledTimes(1);
  });

  it('dedupes ±2m clock-drifted habit keys in session and suppresses PC habit relays on Android native', () => {
    markFiredInSession('habit_h1_2026-12-15_480');
    expect(hasFiredInSession('habit_h1_2026-12-15_481')).toBe(true);
    expect(hasFiredInSession('habit_h1_2026-12-15_485')).toBe(false);

    (window as unknown as { DayRhythmNative?: Record<string, unknown> }).DayRhythmNative = { scheduleExactAlarms: vi.fn() };
    expect(shouldSuppressRemoteHabitOnAndroid({ kind: 'walk_health', occurrenceKey: 'habit_h1_2026-12-15_480' })).toBe(true);
    expect(shouldSuppressRemoteHabitOnAndroid({ kind: 'habit', occurrenceKey: 'habit_h1_2026-12-15_480', action: 'test_ring' })).toBe(false);
    expect(shouldSuppressRemoteHabitOnAndroid({ kind: 'water', occurrenceKey: 'water_1_2026-12-15_480' })).toBe(false);

    expect(readJava('SpircFrameDispatcher.java')).toContain('PcScheduleGate.phoneOwnsHabits(service)');
    expect(readJava('AlarmFirePipeline.java')).toContain('habitSlotKey(occurrenceKey)');
  });
});

describe('Bug 3 — Hydration "تم" single-log & zero-drop reliability', () => {
  it('logs exactly 1 cup per keyed water alert across double-taps, mismatched opIds, and cross-device replays', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T10:00:00Z') });
    const alertKey = 'water_3_2026-12-15_600';
    const { historyRef, handleLogWaterCup } = setupHydration(1, '2026-12-15');

    expect(handleLogWaterCup({ alertKey, dateKey: '2026-12-15' })).toBe(true);
    expect(historyRef.current[6].cupsLogged).toBe(2);
    expect(historyRef.current[6].slots[2]).toBe(true);
    expect(historyRef.current[6].slotOpIds?.[2]).toBe(waterAlertOpId(alertKey));

    // Second tap / different random opId / remote echo for the SAME alertKey must NOT log cup #4.
    expect(handleLogWaterCup({ alertKey, dateKey: '2026-12-15', waterOpId: 'w_nat_other', requirePersistence: true })).toBe(true);
    handleLogWaterCup({ alertKey, dateKey: '2026-12-15', fromRemote: true, waterOpId: 'live_echo' });
    expect(historyRef.current[6].cupsLogged).toBe(2);
    vi.useRealTimers();
  });

  it('never logs water on native_dismiss / native_snooze even when extra.kind is water', () => {
    const logWaterCup = vi.fn();
    applyRemoteAlertConfirmation({
      action: 'native_dismiss',
      extra: { kind: 'water' },
      fallbackOpId: 'sig_1',
      occurrenceKey: 'water_2_2026-12-15_540',
      logWaterCup,
      toggleMedication: vi.fn(),
    });
    expect(logWaterCup).not.toHaveBeenCalled();

    applyRemoteAlertConfirmation({
      action: 'water_confirmed',
      extra: { kind: 'water' },
      fallbackOpId: 'sig_2',
      occurrenceKey: 'water_2_2026-12-15_540',
      logWaterCup,
      toggleMedication: vi.fn(),
    });
    expect(logWaterCup).toHaveBeenCalledWith(expect.objectContaining({
      fromRemote: true,
      waterOpId: 'w_occ_water_2_2026-12-15_540',
      alertKey: 'water_2_2026-12-15_540',
    }));
  });

  it('falls back to activeTimeZone date on native zone mismatch instead of logging 0 cups, and enforces Java guards', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T10:00:00Z') });
    const { historyRef, handleLogWaterCup } = setupHydration(0, '2026-12-15');
    const ok = await persistQuickAction(
      {
        kind: 'water',
        actionId: 'act_w1',
        occurrenceKey: 'water_2_2026-12-15_540',
        hydrationDateKey: '2026-12-16', // stale native zone date not in history
        zoneKnown: true,
        timestampMs: Date.parse('2026-12-15T09:00:00Z'),
      },
      {
        activeTimeZone: 'UTC',
        handleLogWaterCup,
      } as unknown as UseAndroidQuickActionsEffectParams,
    );
    expect(ok).toBe(true);
    expect(historyRef.current[6].cupsLogged).toBe(1);
    vi.useRealTimers();

    expect(readJava('ReminderAlarmReceiver.java')).toContain('if (ActiveAlertStore.matches(context, notifId, identity))');
    expect(readJava('QuickActionProcessor.java')).toContain('"w_occ_" + ref');
    expect(readJava('QuickActionProcessor.java')).toContain('prefs.edit().putString(KEY_PENDING_ACTIONS, queue.toString()).commit()');
  });
});
