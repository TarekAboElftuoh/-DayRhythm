import { describe, expect, it } from 'vitest';
import type { PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { medOccurrenceKey } from './nativeAlarms';
import { followUpOccurrenceKey } from './medicationSafety';
import { resolveMedicationDosesForDay } from './medicationSchedule';
import { buildMedDayContext } from './medDayContext';
import { collectUpNextItems, type UpNextInput } from './upNextCandidates';
import { rankUpNext, type UpNextItem, type UpNextKind } from './upNextRank';

const TODAY = '2026-11-29';
const at = (h: number, m = 0) => h * 60 + m;

const fajr: PrayerTimeItem = {
  id: 'fajr', nameAr: 'الفجر', nameEn: 'Fajr', emojiPair: '🕌 🌌',
  adhanMinutes: at(5), alarmMinutes: at(4, 57), isObligatory: true,
};
const plan = (patch: Record<string, unknown> = {}) =>
  ({ dayStartMin: at(4), todaySuhoorStartMin: null, wakeMin: at(4), suhoorStartMin: null, hydrationSlots: [], ...patch }) as never;

const input = (patch: Partial<UpNextInput> = {}): UpNextInput => ({
  nowMin: at(3, 30), todayCairoIso: TODAY, activeTimeZone: 'Africa/Cairo', blocks: [], prayers: [fajr],
  dailyRhythmPlan: plan(), lifeProfile: DEFAULT_LIFE_PROFILE, travelState: { active: false } as never,
  medications: [], ...patch,
});
const rank = (patch: Partial<UpNextInput> = {}) => {
  const i = input(patch);
  return rankUpNext(collectUpNextItems(i), i.nowMin);
};

const block = (id: string, startMin: number, durationMin = 0): ScheduleBlock =>
  ({ id, startMin, durationMin, emojiPair: '📌', categoryAr: id }) as ScheduleBlock;
const item = (kind: UpNextKind, startMin: number, durationMin = 0): UpNextItem =>
  ({ kind, block: block(`${kind}_${startMin}`, startMin, durationMin) });

describe('Up Next at 03:30', () => {
  it('normal day: wake-up first, then Fajr', () => {
    const r = rank();
    expect(r.main?.kind).toBe('wake');
    expect(r.second).toBeNull();
    expect(r.ordered.map((i) => i.kind)).toEqual(['wake', 'prayer']);
  });

  it('fasting day: Suhoor and wake-up in the same minute are one item', () => {
    const r = rank({ dailyRhythmPlan: plan({ todaySuhoorStartMin: at(4) }) });
    expect(r.ordered.map((i) => i.kind)).toEqual(['suhoor', 'prayer']);
    expect(r.main?.block.categoryAr).toBe('السحور والاستيقاظ');
  });

  it('shows Fajr with the adhan alert off (no prayer blocks on the schedule)', () => {
    const r = rank({ nowMin: at(4, 30), blocks: [] });
    expect(r.main?.block.id).toBe('prayer_fajr');
  });
});

describe('Up Next ranking', () => {
  it('breaks a same-minute tie by kind', () => {
    const kinds: UpNextKind[] = ['cup', 'habit', 'task', 'event', 'sun', 'dose', 'wake', 'prayer'];
    expect(rankUpNext(kinds.map((k) => item(k, 600)), 590).ordered.map((i) => i.kind)).toEqual([...kinds].reverse());
  });

  it.each([[91, null], [90, 'sun'], [89, 'sun']])('sun %i minutes away: second line %s', (away, second) => {
    const r = rankUpNext([item('event', 510, 5), item('sun', 500 + (away as number), 15)], 500);
    expect(r.second?.kind ?? null).toBe(second);
  });

  it('shows what comes during a long event, keeping a running prayer visible', () => {
    const items = [item('event', 540, 480), item('prayer', 720, 20), item('dose', 780)];
    expect(rankUpNext(items, 600).main?.kind).toBe('event');
    expect(rankUpNext(items, 600).second?.kind).toBe('prayer');
    expect(rankUpNext(items, 725).second?.kind).toBe('prayer');
    expect(rankUpNext(items, 765).second?.kind).toBe('dose');
  });
});

describe("tomorrow's Suhoor and wake-up across midnight", () => {
  const night = plan({ dayStartMin: at(0, 30), wakeMin: at(0, 30), suhoorStartMin: at(0, 30) });
  const tomorrow = (nowMin: number) =>
    rank({ nowMin, dailyRhythmPlan: night, prayers: [] }).ordered.map((i) => [i.kind, i.block.startMin]);

  it('appears only within 90 minutes', () => {
    expect(tomorrow(at(22, 59))).toEqual([]);
    expect(tomorrow(at(23))).toEqual([['suhoor', 1440 + at(0, 30)]]);
  });
});

describe('Up Next dose window', () => {
  const medication = { id: 'm', name: 'Medicine', time24: '08:00', doseNote: '', takenDateKey: '', calendarEventId: '' };

  it.each([[464, false], [465, true], [480, true], [600, true], [601, false]])(
    'includes the same doses in candidate collection and ranking at minute %i',
    (nowMin, included) => {
      const candidates = collectUpNextItems(input({ nowMin, medications: [medication] }));
      expect(candidates.some((candidate) => candidate.kind === 'dose')).toBe(included);
      expect(rankUpNext([item('dose', 480)], nowMin).main?.kind === 'dose').toBe(included);
    }
  );
});

describe('Up Next sun sessions', () => {
  const sun = block('sunlight_morning', at(7), 15);
  const kinds = (patch: Partial<UpNextInput>) =>
    rank({ prayers: [], dailyRhythmPlan: plan({ dayStartMin: 0, wakeMin: 0 }), blocks: [sun], ...patch }).ordered.map((i) => i.kind);

  it('shows cloudy sessions and respects travel and Quiet Day', () => {
    expect(kinds({})).toEqual(['sun']);
    expect(kinds({ sunlightSessions: [{ id: 'morning', isCloudBlocked: true } as never] })).toEqual(['sun']);
    expect(kinds({ travelState: { active: true, deferredCategories: ['sunlight'] } as never })).toEqual([]);
    expect(kinds({ lifeProfile: { ...DEFAULT_LIFE_PROFILE, lowEnergyDateKey: TODAY } })).toEqual([]);
  });
});

describe('Up Next dismissed dose', () => {
  const med = { id: 'm', name: 'Medicine', time24: '08:00', doseNote: '', takenDateKey: '', calendarEventId: '' };
  const event = block('event_9', at(9));
  const nowMin = at(8, 5);
  const doseKey = () => {
    const i = input({ prayers: [], dailyRhythmPlan: plan({ dayStartMin: 0, wakeMin: 0 }) });
    const day = buildMedDayContext({ dateIso: TODAY, prayers: i.prayers, plan: i.dailyRhythmPlan, profile: i.lifeProfile });
    return medOccurrenceKey('m', resolveMedicationDosesForDay(med as never, day).doses[0], TODAY);
  };
  const mainKind = (isOccurrenceDismissed?: (k: string) => boolean) =>
    rank({
      nowMin, medications: [med], blocks: [{ ...event, source: 'google_calendar' } as ScheduleBlock], prayers: [],
      dailyRhythmPlan: plan({ dayStartMin: 0, wakeMin: 0 }), isOccurrenceDismissed,
    }).main?.kind;

  it('keeps the dose as main until it is dismissed', () => {
    expect(mainKind()).toBe('dose');
    expect(mainKind(() => false)).toBe('dose');
  });
  it('drops a dose whose occurrence key was dismissed', () => {
    const key = doseKey();
    expect(mainKind((k) => k === key)).not.toBe('dose');
  });
  it('drops a dose whose follow-up key was dismissed', () => {
    const follow = followUpOccurrenceKey(doseKey());
    expect(mainKind((k) => k === follow)).not.toBe('dose');
  });
});

describe('Up Next duplicate block ids', () => {
  it('lists a habit that arrives twice once', () => {
    const habit = { ...block('habit_walk', at(9)) } as ScheduleBlock;
    const items = collectUpNextItems(input({ nowMin: at(8), blocks: [habit], habitBlocks: [habit], prayers: [] }));
    expect(items.filter((i) => i.block.id === 'habit_walk')).toHaveLength(1);
  });
});
