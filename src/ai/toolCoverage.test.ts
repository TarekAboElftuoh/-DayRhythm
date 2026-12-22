import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAiRuntimeActions, type AiRuntimeSource } from '../app/useAiRuntimeActions';
import { planDayTaskActions } from '../app/dayTaskActions';
import { DEFAULT_LIFE_PROFILE } from '../engines/lifeRhythmEngine';
import { readScreenShieldPrefs } from '../engines/screenShieldEngine';
import { extractPendingProposalFromFunctionCalls } from '../services/geminiSanitizer/proposalExtractor';
import type { PendingProposal } from '../types/dayrhythm';
import { runDirectAction } from './registry';
import type { ReadToolContext } from './readTools';

const reply = (name: string, args: Record<string, unknown>): PendingProposal => {
  const proposal = extractPendingProposalFromFunctionCalls([{ name, args: { summaryAr: 'x', ...args } }], {
    settingsSnapshot: { lifeProfile: DEFAULT_LIFE_PROFILE }, skipScheduleGuard: true,
  });
  if (!proposal) throw new Error(`no proposal for ${name}`);
  return proposal;
};

function fakeApp() {
  const day = { dateKey: '2026-12-22', labelAr: '', cupsLogged: 0, targetCups: 8, slots: [false, false] };
  return {
    activeTimeZone: 'Africa/Cairo',
    hydrationHistoryRef: { current: [day] },
    handleLogWaterCup: vi.fn(() => { day.slots[day.slots.indexOf(false)] = true; return true; }),
    handleToggleWaterSlot: vi.fn(),
    focusController: { blocks: [], startFocus: vi.fn(), toggleRun: vi.fn(), extend5: vi.fn(), completeFocus: vi.fn() },
    pomodoro: { isRunning: false },
    activeSanctuary: { type: 'none', labelAr: '' },
    persistentAlert: { id: 'a', occurrenceKey: 'k', title: 'تنبيه' },
    handleAcknowledgeAudioAlert: vi.fn(),
    handleSnoozeAlert: vi.fn(),
    medications: [],
    periodicRituals: [{ id: 'room_weekly' }],
    handleCompletePeriodicRitual: vi.fn(),
    handlePostponePeriodicRitual: vi.fn(),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T10:00:00Z') });
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal('window', { localStorage, dispatchEvent: vi.fn() });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('one command per tool', () => {
  it('runtime tools change state', async () => {
    const app = fakeApp();
    const run = createAiRuntimeActions(() => app as unknown as AiRuntimeSource);

    await run.hydrationActions(reply('propose_hydration_actions', { hydrationActions: [{ operation: 'add_cups', cups: 2 }] }).hydrationActions!);
    expect(app.hydrationHistoryRef.current[0].slots).toEqual([true, true]);
    await run.focusActions(reply('propose_focus_actions', { focusActions: [{ operation: 'start', minutes: 25 }] }).focusActions!);
    expect(app.focusController.startFocus).toHaveBeenCalledWith(null, 25);
    await run.alarmActions(reply('propose_alarm_actions', { alarmActions: [{ operation: 'snooze_active', occurrenceKey: 'k', minutes: 10 }] }).alarmActions!);
    expect(app.handleSnoozeAlert).toHaveBeenCalledWith(app.persistentAlert, 10);
    await run.shieldActions(reply('propose_shield_actions', { shieldActions: [{ operation: 'enable' }] }).shieldActions!);
    expect(readScreenShieldPrefs().enabled).toBe(true);
    await run.ritualActions(reply('propose_ritual_actions', { ritualActions: [{ operation: 'postpone', ritualId: 'room_weekly', days: 2 }] }).ritualActions!);
    expect(app.handlePostponePeriodicRitual).toHaveBeenCalledWith('room_weekly', 2);
  });

  it('proposal tools carry the command to their executor', () => {
    const calendar = reply('propose_calendar_actions', { actions: [{ operation: 'create', title: 'اجتماع', startTime24: '15:00' }] });
    expect(calendar.actions[0]).toMatchObject({ title: 'اجتماع', dateIso: '2026-12-22' });
    const tasks = reply('propose_task_actions', { taskActions: [{ operation: 'create', title: 'تقرير', priority: 'high' }] });
    expect(planDayTaskActions(tasks.taskActions!, [], 1).writes[0]).toMatchObject({ kind: 'upsert', task: { priority: 'high' } });
    expect(reply('propose_medication_actions', { medicationActions: [{ operation: 'add', name: 'فيتامين د' }] }).medicationActions).toHaveLength(1);
    expect(reply('propose_creative_actions', { creativeActions: [{ operation: 'add', name: 'رسم' }] }).creativeActions).toHaveLength(1);
    expect(reply('propose_habit_actions', { habitActions: [{ operation: 'add', title: 'قراءة' }] }).habitActions).toHaveLength(1);
    expect(reply('propose_memory_actions', { memoryActions: [{ operation: 'add', category: 'general', ruleText: 'قاعدة' }] }).memoryActions).toHaveLength(1);
    expect(reply('propose_profile_updates', { weightKg: 81 }).profileUpdates).toMatchObject({ weightKg: 81 });
    expect(reply('update_app_settings', { patch: { timelineView: 'list' } }).settingsPatchProposal?.patch.timelineView).toBe('list');
  });

  it('read tools answer from the payload', async () => {
    const day = {
      dateIso: '2026-12-22', timeZone: 'Africa/Cairo', hydrationHistory: [], plan: { activeTargetCups: 8, hydrationSlots: [] },
      runtime: { activeAlert: { occurrenceKey: 'k', title: 'تنبيه' } },
    };
    const context = { payload: { localReadState: { day } }, now: new Date() } as unknown as ReadToolContext;
    await expect(runDirectAction({ name: 'get_live_status', args: {} }, context)).resolves
      .toMatchObject({ activeAlert: { occurrenceKey: 'k' }, water: { targetCups: 8 } });
    for (const name of ['get_day', 'get_history', 'get_settings', 'search_memory']) {
      await expect(runDirectAction({ name, args: {} }, context)).resolves.toBeDefined();
    }
  });
});
