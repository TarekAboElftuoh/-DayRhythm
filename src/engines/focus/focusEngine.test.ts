import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../rhythm/constants';
import type { PrayerTimeItem, ResolvedHabitPlacement, ScheduleBlock } from '../../types/dayrhythm';
import { profileWaveOneFields, sanitizeSyncedPomodoro } from '../../utils/waveOneSyncFields';
import { collectTodayFocusBlocks, findAutoStartCandidate, focusResultKey } from './focusBlocks';
import { checkFocusSanctuaryConflict, isBlockingFocusSanctuary } from './focusSanctuary';
import {
  completeFocusPomodoro,
  extendFocusPomodoro,
  pauseFocusPomodoro,
  resumeFocusPomodoro,
  startFocusPomodoro,
  updateFinishedFocusOutcome,
} from './focusSession';
import {
  applyFocusBlockWriteBack,
  applyNativeFocusAction,
  buildFocusQuickActions,
  liveFocusSessionSnapshot,
  parseNativeFocusAction,
  toggleAutoStartFocusBlock,
} from './focusNativeActions';

const DATE_KEY = '2026-12-12'; // Saturday

const PRAYERS: PrayerTimeItem[] = [
  { id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🕌', adhanMinutes: 310, alarmMinutes: 307, isObligatory: true },
  { id: 'dhuhr', nameAr: 'الظهر', nameEn: 'Dhuhr', emojiPair: '🕌', adhanMinutes: 710, alarmMinutes: 707, isObligatory: true },
  { id: 'asr', nameAr: 'العصر', nameEn: 'Asr', emojiPair: '🕌', adhanMinutes: 880, alarmMinutes: 877, isObligatory: true },
  { id: 'maghrib', nameAr: 'المغرب', nameEn: 'Maghrib', emojiPair: '🕌', adhanMinutes: 1020, alarmMinutes: 1017, isObligatory: true },
  { id: 'isha', nameAr: 'العشاء', nameEn: 'Isha', emojiPair: '🕌', adhanMinutes: 1110, alarmMinutes: 1107, isObligatory: true },
];

const IDLE_POMODORO = {
  phase: 'focus' as const,
  presetMinutes: 25 as const,
  remainingSeconds: 1500,
  totalSeconds: 1500,
  isRunning: false,
  completedCycles: 0,
};

function makeBlock(overrides: Partial<ScheduleBlock>): ScheduleBlock {
  return {
    id: 'blk_1', emojiPair: '💻', categoryAr: 'مراجعة الكود', startMin: 600, durationMin: 45,
    minDurationMin: 15, isAnchor: false, travelGroup: 'B_WORK', canShiftEvening: true,
    completed: false, deleted: false, ...overrides,
  };
}

describe('focusBlocks & auto-start', () => {
  it('collects today events, timed tasks, and placed habits while skipping prayers/deleted/all-day', () => {
    const habitPlacement = {
      habit: { id: 'h1', title: '📖 قراءة', status: 'active', completedDates: [], reminderOnly: false },
      dueToday: true,
      completedToday: false,
      slot: { startMin: 660, endMin: 690 },
    } as unknown as ResolvedHabitPlacement;

    const blocks = collectTodayFocusBlocks({
      dateKey: DATE_KEY,
      liveBlocks: [
        makeBlock({ id: 'evt_1', categoryAr: 'تصميم الواجهة', startMin: 600, durationMin: 30 }),
        makeBlock({ id: 'prayer_dhuhr', isAnchor: true, source: 'prayer', startMin: 710, durationMin: 20 }),
        makeBlock({ id: 'del_1', deleted: true, startMin: 500, durationMin: 20 }),
        makeBlock({ id: 'all_day', isAllDay: true, startMin: 0, durationMin: 1440 }),
      ],
      timedDayTasks: [{ id: 'dt1', title: 'كتابة الاختبارات', startMin: 630, durationMin: 25, completed: false }],
      resolvedHabits: [habitPlacement],
      autoStartFocusBlockIds: ['daytask_dt1'],
      focusBlockResults: {
        [`${DATE_KEY}:evt_1`]: { sessionId: 's1', actualMinutes: 28, outcome: 'completed', completedAtMs: 5000 },
      },
    });

    expect(blocks.map((b) => [b.blockId, b.kind, b.autoStart])).toEqual([
      ['evt_1', 'event', false],
      ['daytask_dt1', 'task', true],
      ['habit_h1', 'habit', false],
    ]);
    expect(blocks[0].result?.actualMinutes).toBe(28);
  });

  it('triggers auto-start only inside start window and never during prayer/sleep sanctuary', () => {
    const blocks = collectTodayFocusBlocks({
      dateKey: DATE_KEY,
      liveBlocks: [makeBlock({ id: 'evt_auto', startMin: 600, durationMin: 30 })],
      autoStartFocusBlockIds: ['evt_auto'],
    });
    const triggered = new Set<string>();

    expect(findAutoStartCandidate({ blocks, nowMin: 599, activeSanctuaryType: 'none', isRunning: false, alreadyTriggeredKeys: triggered })).toBeNull();
    expect(findAutoStartCandidate({ blocks, nowMin: 600, activeSanctuaryType: 'prayer', isRunning: false, alreadyTriggeredKeys: triggered })).toBeNull();
    expect(findAutoStartCandidate({ blocks, nowMin: 600, activeSanctuaryType: 'sleep', isRunning: false, alreadyTriggeredKeys: triggered })).toBeNull();
    expect(findAutoStartCandidate({ blocks, nowMin: 600, activeSanctuaryType: 'none', isRunning: true, alreadyTriggeredKeys: triggered })).toBeNull();

    const hit = findAutoStartCandidate({ blocks, nowMin: 602, activeSanctuaryType: 'none', isRunning: false, alreadyTriggeredKeys: triggered });
    expect(hit?.blockId).toBe('evt_auto');

    triggered.add(focusResultKey(DATE_KEY, 'evt_auto'));
    expect(findAutoStartCandidate({ blocks, nowMin: 602, activeSanctuaryType: 'none', isRunning: false, alreadyTriggeredKeys: triggered })).toBeNull();
  });
});

describe('focusSanctuary (D2)', () => {
  it('detects prayer overlap, offers shorten-to-fit, and never mutates adhanMinutes or prayerDurations', () => {
    const profile = { ...DEFAULT_LIFE_PROFILE, prayerDurations: { fajr: 40, dhuhr: 20, asr: 25, maghrib: 20, isha: 20, jumuah: 50 } };
    const beforePrayers = JSON.stringify(PRAYERS);
    const beforeDurations = JSON.stringify(profile.prayerDurations);

    const conflict = checkFocusSanctuaryConflict({
      startMin: 868, // 12 min before Asr at 880
      plannedMinutes: 25,
      dateKey: DATE_KEY,
      prayers: PRAYERS,
      prayerProfile: profile,
      bedtimeMin: 1380,
      wakeMin: 360,
    });

    expect(conflict).toMatchObject({
      kind: 'prayer',
      minutesUntilStart: 12,
      canShortenToFit: true,
      shortenedMinutes: 12,
      resumeAfterMin: 905, // 880 + 25
    });
    expect(JSON.stringify(PRAYERS)).toBe(beforePrayers);
    expect(JSON.stringify(profile.prayerDurations)).toBe(beforeDurations);
  });

  it('detects cross-midnight sleep overlap and marks prayer/sleep as blocking sanctuaries', () => {
    const conflict = checkFocusSanctuaryConflict({
      startMin: 1377, // 3 min before 23:00 bedtime -> cannot shorten (<5)
      plannedMinutes: 25,
      dateKey: DATE_KEY,
      prayers: PRAYERS,
      prayerProfile: DEFAULT_LIFE_PROFILE,
      bedtimeMin: 1380,
      wakeMin: 360,
    });
    expect(conflict).toMatchObject({ kind: 'sleep', minutesUntilStart: 3, canShortenToFit: false, resumeAfterMin: 360 });
    expect(isBlockingFocusSanctuary('prayer')).toBe(true);
    expect(isBlockingFocusSanctuary('sleep')).toBe(true);
    expect(isBlockingFocusSanctuary('meeting')).toBe(false);
  });
});

describe('focusSession lifecycle, write-back & native quick actions', () => {
  it('maintains 1A0 sync invariants across start, pause, resume, +5, complete, and outcome update', () => {
    const started = startFocusPomodoro(IDLE_POMODORO, {
      title: 'مراجعة الخطة',
      plannedMinutes: 25,
      block: { blockId: 'evt_1', dateKey: DATE_KEY },
      nowMs: 1_000_000,
      id: 'focus_1',
    });
    expect(sanitizeSyncedPomodoro(started)).toEqual(started);

    const paused = pauseFocusPomodoro(started, 1080, 1_420_000); // 7 min elapsed
    expect(paused.focusSession?.phase).toBe('paused');
    expect(paused.focusSession?.endsAtMs).toBeNull();
    expect(paused.focusSession?.elapsedMinutes).toBe(7);
    expect(sanitizeSyncedPomodoro(paused)).toEqual(paused);

    const resumed = resumeFocusPomodoro(paused, 1080, 1_500_000);
    expect(resumed.focusSession?.phase).toBe('running');
    expect(resumed.focusSession?.endsAtMs).toBe(1_500_000 + 1080 * 1000);
    expect(sanitizeSyncedPomodoro(resumed)).toEqual(resumed);

    const extended = extendFocusPomodoro(resumed, 900, 5, 1_680_000);
    expect(extended.focusSession?.plannedMinutes).toBe(30);
    expect(extended.remainingSeconds).toBe(1200);
    expect(sanitizeSyncedPomodoro(extended)).toEqual(extended);

    const done = completeFocusPomodoro(extended, 600, 'partial', 1_980_000); // 20 min elapsed out of 30
    expect(done.next.focusSession?.phase).toBe('finished');
    expect(done.writeBack?.key).toBe(`${DATE_KEY}:evt_1`);
    expect(done.writeBack?.result).toEqual({
      sessionId: 'focus_1',
      actualMinutes: 20,
      outcome: 'partial',
      completedAtMs: 1_980_000,
    });
    expect(sanitizeSyncedPomodoro(done.next)).toEqual(done.next);

    const updated = updateFinishedFocusOutcome(done.next, 'completed', 1_990_000);
    expect(updated.writeBack?.result.outcome).toBe('completed');

    let profile = applyFocusBlockWriteBack(DEFAULT_LIFE_PROFILE, done.writeBack!.block, updated.writeBack!.result);
    profile = toggleAutoStartFocusBlock(profile, 'evt_1');
    const syncedProfileFields = profileWaveOneFields(profile);
    expect(syncedProfileFields.autoStartFocusBlockIds).toEqual(['evt_1']);
    expect(syncedProfileFields.focusBlockResults?.[`${DATE_KEY}:evt_1`]?.actualMinutes).toBe(20);
  });

  it('handles inbound native actions with sessionId matching and builds quick actions', () => {
    const running = startFocusPomodoro(IDLE_POMODORO, {
      title: 'جلسة برمجة',
      plannedMinutes: 25,
      block: { blockId: 'daytask_9', dateKey: DATE_KEY },
      nowMs: 2_000_000,
      id: 'focus_9',
    });

    expect(buildFocusQuickActions(liveFocusSessionSnapshot(running, 1200)).map((a) => a.action)).toEqual([
      'focus_pause', 'focus_extend_5', 'focus_complete',
    ]);

    const wrongSession = applyNativeFocusAction(
      running,
      { action: 'focus_pause', actionId: 'a0', sessionId: 'focus_other' },
      1200,
      2_300_000
    );
    expect(wrongSession.matched).toBe(false);

    const parsedAndroid = parseNativeFocusAction({ kind: 'focus_pause', actionId: 'a1', sessionId: 'focus_9' });
    const paused = applyNativeFocusAction(running, parsedAndroid!, 1200, 2_300_000);
    expect(paused.matched).toBe(true);
    expect(paused.next.isRunning).toBe(false);
    expect(buildFocusQuickActions(liveFocusSessionSnapshot(paused.next, 1200)).map((a) => a.action)).toEqual([
      'focus_resume', 'focus_extend_5', 'focus_complete',
    ]);

    const doneAction = parseNativeFocusAction({ type: 'focus-action', action: 'focus_complete', actionId: 'a2', sessionId: 'focus_9' });
    const completed = applyNativeFocusAction(paused.next, doneAction!, 900, 2_600_000);
    expect(completed.matched).toBe(true);
    expect(completed.writeBack?.key).toBe(`${DATE_KEY}:daytask_9`);
    expect(completed.writeBack?.result.actualMinutes).toBe(10);
    expect(liveFocusSessionSnapshot(completed.next, 0)).toBeNull();
  });
});
