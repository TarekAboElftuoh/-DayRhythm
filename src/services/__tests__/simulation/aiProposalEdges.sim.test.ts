import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SetStateAction } from 'react';
import { collectProposalFragments } from '../../../ai/registry';
import { planDayTaskActions } from '../../../app/dayTaskActions';
import { applyMemoryActions } from '../../../app/memoryRuleActions';
import { useCreativeHandlers } from '../../../app/useCreativeHandlers';
import { useMedicationProposalExecutor } from '../../../hooks/medications/proposalHandler';
import type { CreativeActivityItem, MedicationItem } from '../../../types/dayrhythm';
import { resolveCalendarActionTargets } from '../../../utils/appHelpers/googleActions';

vi.mock('react', () => ({ useCallback: (callback: unknown) => callback }));
vi.mock('../../cloudStateService', () => ({ dismissActiveAlarmInCloud: vi.fn() }));

beforeEach(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }));
afterEach(() => vi.unstubAllGlobals());

const propose = (name: string, args: Record<string, unknown>) =>
  collectProposalFragments([{ name, args }], { fallbackDateIso: '2026-12-31' });

const med: MedicationItem = {
  id: 'm1', name: 'Med', time24: '08:00', times24: ['08:00'], takenDateKey: '', doseNote: '', calendarEventId: '',
};
async function runMeds(args: Record<string, unknown>[]) {
  let meds = [med];
  const toast = vi.fn();
  const run = useMedicationProposalExecutor({
    activeTimeZone: 'Africa/Cairo',
    setMedications: (v: SetStateAction<MedicationItem[]>) => { meds = typeof v === 'function' ? v(meds) : v; },
    persistAndSyncMedications: vi.fn(), getEffectiveUid: () => '', clientIdRef: { current: 'c' },
    onMedicationConfirmedAlertCleanup: vi.fn(), showToast: toast,
  });
  const actions = propose('propose_medication_actions', { medicationActions: args }).medicationActions!;
  await run(actions);
  return { meds, toast };
}

describe('AI medication times', () => {
  it('a one-digit hour keeps the schedule instead of wiping it', async () => {
    const { meds } = await runMeds([{ operation: 'update', name: 'Med', times24: ['9:00'] }]);
    expect(meds[0].times24).toEqual(['09:00']);
  });

  it.each([['25:00'], ['9pm'], ['after lunch']])('an unreadable time %s changes nothing and says so', async (bad) => {
    const { meds, toast } = await runMeds([
      { operation: 'update', name: 'Med', times24: [bad] },
      { operation: 'add', name: 'Other', time24: bad },
    ]);
    expect(meds).toEqual([med]);
    expect(toast).toHaveBeenCalledWith(expect.any(String), 'error');
  });
});

describe('AI tasks, memory, creative and calendar edges', () => {
  it.each([[undefined], [''], ['   '], [12]])('refuses a task create with title %j', (title) => {
    expect(() => planDayTaskActions([{ operation: 'create', title } as never], [], 1)).toThrow();
  });

  it('a repeated identical create in one reply makes one item', () => {
    const create = { operation: 'create', title: 'Buy milk' };
    const calls = [
      { name: 'propose_task_actions', args: { taskActions: [create, { ...create }] } },
      { name: 'propose_task_actions', args: { taskActions: [{ ...create }, { operation: 'create', title: 'Tea' }] } },
    ];
    const out = collectProposalFragments(calls, { fallbackDateIso: '2026-12-31' });
    expect(out.taskActions?.map((a) => a.title)).toEqual(['Buy milk', 'Tea']);
  });

  it.each([['add'], ['update'], ['remove']])('a %s memory action without text neither throws nor writes blanks', (operation) => {
    const prev = [{ id: 'a', ruleText: 'keep', category: 'general', source: 'gemini' }] as never[];
    expect(applyMemoryActions(prev, [{ operation, category: 'general' } as never], ['new'])).toEqual(prev);
  });

  it('nameless or ambiguous creative actions touch nothing', async () => {
    let list = [
      { id: 'c1', name: 'Oil painting', loggedDates: [] },
      { id: 'c2', name: 'Wall painting', loggedDates: [] },
    ] as unknown as CreativeActivityItem[];
    const before = structuredClone(list);
    const { handleExecuteCreativeActions } = useCreativeHandlers({
      activeTimeZone: 'Africa/Cairo',
      setCreativeActivities: (v) => { list = typeof v === 'function' ? v(list) : v; },
      pushToTasksVaultImmediately: async () => {}, pushFullCloudBackupImmediately: async () => true,
      handleExecuteCalendarActions: async () => ({ googleSynced: false, results: [] }), showToast: () => {},
    });
    const results = await handleExecuteCreativeActions([
      { operation: 'log_session' }, { operation: 'log_session', name: '' }, { operation: 'remove' },
      { operation: 'add' }, { operation: 'log_session', name: 'painting' },
    ] as never);
    expect(results).toEqual([]);
    expect(list).toEqual(before);
  });

  it.each([['25:00'], ['noon'], ['10:75']])('refuses a calendar write at %s', (startTime24) => {
    expect(() => resolveCalendarActionTargets([{ operation: 'create', title: 'x', startTime24 } as never], [])).toThrow();
  });
});

describe('AI dose anchors and deletes', () => {
  it.each([
    ['list', [{ time24: '9:00', ref: 'wake', edge: 'after', offsetMin: 15 }]],
    ['map', { '9:00': { ref: 'wake', edge: 'after', offsetMin: 15 } }],
  ])('a one-digit hour keeps its anchor (%s)', async (_shape, doseAnchors) => {
    const { meds } = await runMeds([{ operation: 'update', name: 'Med', times24: ['9:00'], doseAnchors }]);
    expect(meds[0].doseAnchors).toEqual({ '09:00': { ref: 'wake', edge: 'after', offsetMin: 15 } });
  });

  it('a delete is not refused for a time it never uses', () => {
    const events = [{ id: 'e1', summary: 'x', start: '2026-12-31T10:00:00' }] as never[];
    expect(() => resolveCalendarActionTargets([{ operation: 'delete', title: 'x', eventId: 'e1', startTime24: 'noon' } as never], events)).not.toThrow();
  });
});
