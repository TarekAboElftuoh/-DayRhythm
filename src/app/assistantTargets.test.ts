/** Audit P1-8 / P1-9: the assistant changes only the item it named, and "done today" follows the habit rules. */
import { describe, expect, it, vi } from 'vitest';
import type { SetStateAction } from 'react';
import { sanitizeDynamicHabit } from '../firebase/sanitizeHabit';
import { useMedicationProposalExecutor } from '../hooks/medications/proposalHandler';
import type { HabitActionProposal, MedicationActionProposal, MedicationItem } from '../types/dayrhythm';
import { applyHabitActions } from './applyHabitActions';

vi.mock('react', () => ({ useCallback: (callback: unknown) => callback }));
vi.mock('../services/cloudStateService', () => ({ dismissActiveAlarmInCloud: vi.fn() }));

const TODAY = '2026-12-31';
const habit = (id: string, title: string, over: object = {}) =>
  sanitizeDynamicHabit({ id, title, status: 'active', anchor: 'duha', durationMin: 10, ...over });
const run = (habits: ReturnType<typeof habit>[], action: Partial<HabitActionProposal>, pause?: object) =>
  applyHabitActions(habits, [{ operation: 'remove', title: 'قراءة', ...action } as HabitActionProposal], TODAY, undefined, pause as never);

describe('assistant habit targets', () => {
  const quran = habit('h1', 'قراءة القرآن');

  it.each(['remove', 'update', 'pause', 'toggle_today'] as const)('%s with an unknown id changes nothing', (operation) => {
    const { next, results, refused } = run([quran], { operation, habitId: 'gone' });
    expect(next).toEqual([quran]);
    expect(results).toEqual([]);
    expect(refused).toHaveLength(1);
  });

  it('refuses a partial title that fits two habits', () => {
    const { next, refused } = run([quran, habit('h2', 'قراءة كتاب')], {});
    expect(next).toHaveLength(2);
    expect(refused).toHaveLength(1);
  });

  it('takes the only partial match, and lets the id win over a title', () => {
    expect(run([quran], {}).next).toEqual([]);
    const both = [habit('h1', 'قراءة'), habit('h2', 'قراءة كتاب')];
    expect(run(both, { habitId: 'h2' }).next.map((h) => h.id)).toEqual(['h1']);
  });

  it('records "done today" like a tap, but not on a skipped or paused day', () => {
    const toggle = { operation: 'toggle_today' as const, title: 'قراءة القرآن' };
    expect(run([quran], toggle).next[0]).toMatchObject({ completedDates: [TODAY], consistency30Day: { completedDays: 1 } });
    const skipped = run([habit('h1', 'قراءة القرآن', { dayOutcomes: { [TODAY]: 'skipped' } })], toggle);
    expect(skipped.next[0].completedDates).toEqual([]);
    expect(skipped.results).toEqual([]);
    expect(skipped.refused).toHaveLength(1);
    const paused = run([quran], toggle, { kind: 'rest', startDate: TODAY, endDate: TODAY });
    expect(paused.next[0].completedDates).toEqual([]);
    expect(paused.refused).toHaveLength(1);
  });
});

const med = (id: string, name: string): MedicationItem => ({
  id, name, time24: '08:00', times24: ['08:00'], takenDateKey: '', doseNote: '', calendarEventId: '',
});

describe('assistant medication targets', () => {
  async function apply(items: MedicationItem[], action: MedicationActionProposal) {
    let medications = items;
    const showToast = vi.fn();
    const execute = useMedicationProposalExecutor({
      activeTimeZone: 'Africa/Cairo',
      setMedications: (prev: SetStateAction<MedicationItem[]>) => {
        medications = typeof prev === 'function' ? prev(medications) : prev;
      },
      persistAndSyncMedications: vi.fn(), getEffectiveUid: () => 'u', clientIdRef: { current: 'c' },
      onMedicationConfirmedAlertCleanup: vi.fn(), showToast,
    });
    const results = await execute([action]);
    return { names: medications.map((m) => m.name), results, showToast };
  }

  it.each([
    ['a shorter name inside the asked one', [med('a', 'فيتامين')], { name: 'فيتامين د' }],
    ['two partial matches', [med('a', 'فيتامين د'), med('b', 'فيتامين سي')], { name: 'فيتامين' }],
    ['an unknown id', [med('a', 'فيتامين')], { name: 'فيتامين', medicationId: 'gone' }],
  ])('does not delete on %s, and says so', async (_case, items, fields) => {
    const { names, results, showToast } = await apply(items, { operation: 'remove', ...fields });
    expect(names).toEqual(items.map((m) => m.name));
    expect(results).toEqual([]);
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining(fields.name), 'error');
  });

  it('still deletes the only partial match', async () => {
    expect((await apply([med('a', 'فيتامين د')], { operation: 'remove', name: 'فيتامين' })).names).toEqual([]);
  });

  it('does not edit on an unknown id', async () => {
    const { results } = await apply([med('a', 'فيتامين')], { operation: 'update', name: 'فيتامين', medicationId: 'gone' });
    expect(results).toEqual([]);
  });
});
