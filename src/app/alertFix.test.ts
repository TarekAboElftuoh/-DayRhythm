import { describe, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { MedicationItem } from '../types/dayrhythm';
import { isDoseTakenOn as isDoseTaken } from '../engines/rhythm/medDayContext';
import { shouldCloseActive } from './alertMatch';
import { enqueueAlert, queuedAlertCount, removeQueuedAlerts, takeNextAlert } from './alertQueue';
import { completeAlertItem, type CompleteAlertDeps } from './completeAlertItem';

const card = { id: 'med_a_2026-01-01_60', createdAtMs: 1_000_000, occurrenceKey: 'med_a_2026-01-01_60', category: 'medication', medicationId: 'a' };

describe('shouldCloseActive', () => {
  it('keyed signal closes only the exact occurrence', () => {
    expect(shouldCloseActive(card, { occurrenceKey: card.occurrenceKey })).toBe(true);
    expect(shouldCloseActive(card, { occurrenceKey: 'water_1_2026-01-01_60', alertId: 'water' })).toBe(false);
  });

  it('unkeyed signal must name the card', () => {
    expect(shouldCloseActive(card, {})).toBe(false);
    expect(shouldCloseActive(card, { alertId: 'all' })).toBe(false);
    expect(shouldCloseActive(card, { action: 'water_confirmed' })).toBe(false);
    expect(shouldCloseActive(card, { alertId: 'a' })).toBe(true);
    expect(shouldCloseActive({ id: 'charge_x', createdAtMs: 0 }, { alertId: 'charge' })).toBe(true);
    expect(shouldCloseActive({ id: 'x', createdAtMs: 0 }, {})).toBe(true);
  });

  it('ignores an unkeyed signal older than the card', () => {
    expect(shouldCloseActive(card, { alertId: 'a', timestampMs: 1 })).toBe(false);
  });
});

const item = (patch: Partial<PersistentAlertItem>): PersistentAlertItem => ({
  id: 'x', emoji: '🔔', title: 't', sourceLabel: 's', time12h: '1', category: 'general', createdAtMs: 0, durationMs: 60_000, ...patch,
});

describe('completeAlertItem', () => {
  const run = (patch: Partial<PersistentAlertItem>) => {
    const deps: CompleteAlertDeps = {
      logWater: vi.fn(), confirmMedication: vi.fn(), completeHabit: vi.fn(),
      completeDayTask: vi.fn(), completeGoogleTask: vi.fn(), completeBlock: vi.fn(),
    };
    completeAlertItem(item(patch), deps);
    return Object.entries(deps).flatMap(([name, fn]) => vi.mocked(fn).mock.calls.map((args: unknown[]) => [name, ...args]));
  };

  it('routes each card to exactly one engine', () => {
    expect(run({ category: 'water' })).toEqual([['logWater']]);
    expect(run({ category: 'medication', medicationId: 'm', medicationDoseTime24: '08:00' })).toEqual([['confirmMedication', 'm', '08:00']]);
    expect(run({ habitId: 'h1', blockId: 'habit_h1' })).toEqual([['completeHabit', 'h1']]);
    expect(run({ blockId: 'habit_h2' })).toEqual([['completeHabit', 'h2']]);
    expect(run({ dayTaskId: 'd1' })).toEqual([['completeDayTask', 'd1']]);
    expect(run({ occurrenceKey: 'daytask_d2_2026-01-01_60' })).toEqual([['completeDayTask', 'd2']]);
    expect(run({ taskId: 'g', taskListId: 'l' })).toEqual([['completeGoogleTask', 'g', 'l', 't']]);
    expect(run({ blockId: 'ev1' })).toEqual([['completeBlock', 'ev1']]);
    expect(run({})).toEqual([]);
  });
});

describe('isDoseTaken', () => {
  const med = { takenDateKey: '2026-01-01', times24: ['08:00', '20:00'], takenDosesToday: ['08:00'] } as MedicationItem;

  it('is per dose, and per day for single-dose meds', () => {
    expect(isDoseTaken(med, '2026-01-01', '08:00')).toBe(true);
    expect(isDoseTaken(med, '2026-01-01', '20:00')).toBe(false);
    expect(isDoseTaken(med, '2026-01-01')).toBe(false);
    expect(isDoseTaken(med, '2026-01-02', '08:00')).toBe(false);
    expect(isDoseTaken({ ...med, times24: ['08:00'] }, '2026-01-01')).toBe(true);
  });
});

describe('alertQueue', () => {
  it('is FIFO, dedupes by occurrence and keeps one charge entry', () => {
    removeQueuedAlerts(() => true);
    enqueueAlert({ item: item({ id: 'a' }) });
    enqueueAlert({ item: item({ id: 'charge_1' }) });
    enqueueAlert({ item: item({ id: 'a' }) });
    enqueueAlert({ item: item({ id: 'charge_2' }) });
    expect(queuedAlertCount()).toBe(2);
    expect(takeNextAlert()?.item.id).toBe('a');
    expect(takeNextAlert()?.item.id).toBe('charge_2');
    expect(takeNextAlert()).toBeUndefined();
  });
});
