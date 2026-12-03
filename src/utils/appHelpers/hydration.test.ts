import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { rollOverHydrationHistoryIfNeeded } from './hydration';
import type { HydrationDayLog } from '../../types/dayrhythm';

// Keep the unit light: these modules pull in Firebase / Gemini clients that the pure helper never touches.
vi.mock('../../firebase', () => ({}));
vi.mock('../../hooks/useMedications', () => ({ MEDS_STORAGE_KEY: 'meds' }));
vi.mock('../../services/apiClient', () => ({
  clearGeminiClientCache: () => undefined,
  sanitizePersistedChats: (x: unknown) => x,
}));

const TZ = 'UTC';
const TODAY = '2026-11-29';

/** 7 days; the last entry carries `lastIso`, earlier ones are placeholders. */
const makeHistory = (lastIso: string, cups: number[], target = 8): HydrationDayLog[] =>
  cups.map((c, i) => ({
    dateKey: i === cups.length - 1 ? lastIso : `day-${i}`,
    labelAr: 'يوم',
    cupsLogged: c,
    targetCups: target,
    slots: Array.from({ length: target }, (_, s) => s < c),
  }));

const cupsOf = (h: HydrationDayLog[]) => h.map((d) => d.cupsLogged);

describe('rollOverHydrationHistoryIfNeeded', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('same day: keeps cups and does not shift history', () => {
    const out = rollOverHydrationHistoryIfNeeded(makeHistory(TODAY, [1, 2, 3, 4, 5, 6, 7]), 8, TZ);
    expect(cupsOf(out)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(out[6].dateKey).toBe(TODAY);
  });

  it('one elapsed day: shifts by one and starts today empty', () => {
    const out = rollOverHydrationHistoryIfNeeded(makeHistory('2026-11-28', [1, 2, 3, 4, 5, 6, 7]), 8, TZ);
    expect(cupsOf(out)).toEqual([2, 3, 4, 5, 6, 7, 0]);
    expect(out[6].dateKey).toBe(TODAY);
  });

  it('three-day gap: the missed days become zero', () => {
    const out = rollOverHydrationHistoryIfNeeded(makeHistory('2026-11-26', [1, 2, 3, 4, 5, 6, 7]), 8, TZ);
    expect(cupsOf(out)).toEqual([4, 5, 6, 7, 0, 0, 0]);
    expect(out[6].dateKey).toBe(TODAY);
  });

  it('gap of exactly 7 days: full reset to zero', () => {
    const out = rollOverHydrationHistoryIfNeeded(makeHistory('2026-11-22', [1, 2, 3, 4, 5, 6, 7]), 8, TZ);
    expect(cupsOf(out)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('gap of 30 days: full reset to zero', () => {
    const out = rollOverHydrationHistoryIfNeeded(makeHistory('2026-10-30', [5, 5, 5, 5, 5, 5, 5]), 8, TZ);
    expect(cupsOf(out)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('past days keep their own cups and target when the target lowers', () => {
    const out = rollOverHydrationHistoryIfNeeded(makeHistory('2026-11-28', [1, 2, 3, 4, 5, 6, 7]), 5, TZ);
    expect(cupsOf(out)).toEqual([2, 3, 4, 5, 6, 7, 0]);
    expect(out.map((d) => d.targetCups)).toEqual([8, 8, 8, 8, 8, 8, 5]);
  });
});
