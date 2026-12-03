import { describe, expect, it } from 'vitest';
import { resolveSunHabitFusions, toFusionPayload, type ResolveSunHabitFusionsInput } from './sunHabitFusion';
import { DEFAULT_LIFE_PROFILE } from './constants';
import type { ComputedSunlightSession } from '../sunlightEngine';
import type { DailyRhythmPlan, DynamicHabit, PrayerTimeItem } from '../../types/dayrhythm';

const prayer = (id: string, adhanMinutes: number) =>
  ({ id, adhanMinutes, isObligatory: id !== 'sunrise', nameAr: id }) as unknown as PrayerTimeItem;
const prayers = [
  prayer('fajr', 270), prayer('sunrise', 360), prayer('dhuhr', 720),
  prayer('asr', 915), prayer('maghrib', 1080), prayer('isha', 1170),
];
const plan = {
  wakeMin: 300, bedtimeMin: 1380, sunriseMin: 360, maghribMin: 1080,
  qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false,
} as unknown as DailyRhythmPlan;
const profile = { ...DEFAULT_LIFE_PROFILE, adhanLeadMinutes: 5, prayerSilenceMinutes: 20, fajrSilenceMinutes: 30 };

const session = (id: ComputedSunlightSession['id'], startMinutes: number, extra: Partial<ComputedSunlightSession> = {}) =>
  ({
    id, enabled: true, labelAr: `جلسة ${id}`, emoji: id === 'morning' ? '🌅' : id === 'noon' ? '☀️' : '🌇',
    descAr: '', startMinutes, endMinutes: startMinutes + 20, windowEndMinutes: startMinutes + 60,
    alertMinutes: startMinutes - 5, durationMinutes: 20, leadMinutes: 5, isCloudBlocked: false,
    cloudNoteAr: null, canSnooze: true, ...extra,
  }) as unknown as ComputedSunlightSession;

const habit = (anchor: DynamicHabit['anchor'], extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id: `h_${anchor}`, title: '🧘 تأمل', status: 'active', anchor, durationMin: 15, completedDates: [], ...extra,
});

const base = (over: Partial<ResolveSunHabitFusionsInput> = {}): ResolveSunHabitFusionsInput => ({
  habits: [habit('sun-morning')],
  todayIso: '2026-01-01',
  todayWeekday: 4,
  isFastingToday: false,
  prayers,
  plan,
  profile,
  sunEnabled: true,
  sunSessions: [session('morning', 375), session('noon', 720), session('evening', 1050)],
  lowEnergyActive: false,
  sunlightDeferredByTravel: false,
  ...over,
});

describe('resolveSunHabitFusions', () => {
  it('never fuses a habit magnetised before or after a sun session', () => {
    const base = {
      todayIso: '2026-12-01', todayWeekday: 2, isFastingToday: false, prayers, plan, profile,
      sunEnabled: true, sunSessions: [session('morning', 375)], lowEnergyActive: false, sunlightDeferredByTravel: false,
    };
    const plain = habit('sun-morning');
    expect(resolveSunHabitFusions({ ...base, habits: [plain] })).toHaveLength(1);
    expect(resolveSunHabitFusions({ ...base, habits: [{ ...plain, magnet: { period: 'sun-morning', edge: 'after' } }] })).toHaveLength(0);
  });

  it('fuses an active due habit with its sun session at the session start', () => {
    const [f] = resolveSunHabitFusions(base());
    expect(f).toMatchObject({
      habitId: 'h_sun-morning', sessionId: 'morning', habitEmoji: '🧘', secondaryEmoji: '🌅',
      triggerMin: 375, sessionStartMinutes: 375, soundFamily: 'sunrise',
      primaryColorHex: '#38BDF8', secondaryColorHex: '#F59E0B',
    });
    expect(f.fusedDescriptionAr).toContain('تأمل');
  });

  it('uses the sun session sound family per anchor and the cached Gemini description', () => {
    const fusions = resolveSunHabitFusions(
      base({ habits: [habit('sun-noon', { fusedDescriptionAr: 'وصف مدمج' }), habit('sun-evening')] })
    );
    expect(fusions.map((f) => f.soundFamily)).toEqual(['noon_sun', 'sunset']);
    expect(fusions[0].fusedDescriptionAr).toBe('وصف مدمج');
    expect(fusions[0].triggerMin).toBe(740);
  });

  it('carries the fusion payload fields', () => {
    const p = toFusionPayload(resolveSunHabitFusions(base())[0]);
    expect(Object.keys(p).sort()).toEqual(
      ['fusedDescriptionAr', 'habitId', 'primaryColorHex', 'secondaryColorHex', 'secondaryEmoji', 'soundFamily']
    );
  });

  it.each([
    ['sun disabled', { sunEnabled: false }],
    ['low energy', { lowEnergyActive: true }],
    ['travel deferred', { sunlightDeferredByTravel: true }],
    ['session disabled', { sunSessions: [session('morning', 375, { enabled: false })] }],
    ['cloud blocked', { sunSessions: [session('morning', 375, { isCloudBlocked: true })] }],
  ] as const)('skips fusion when %s (both alerts fire separately)', (_n, over) => {
    expect(resolveSunHabitFusions(base(over as Partial<ResolveSunHabitFusionsInput>))).toEqual([]);
  });

  it('skips completed, paused, non-sun, fixed-time and moved habits', () => {
    const habits = [
      habit('sun-morning', { id: 'done', completedDates: ['2026-01-01'] }),
      habit('sun-morning', { id: 'paused', status: 'planned' }),
      habit('duha', { id: 'plain' }),
      habit('sun-morning', { id: 'fixed', fixedTime24: '07:00' }),
      habit('sun-morning', { id: 'moved', dailyOverrides: { '2026-01-01': { startMin: 500 } } }),
    ];
    expect(resolveSunHabitFusions(base({ habits }))).toEqual([]);
  });

  it('fuses only one habit per session; the rest keep their own alert', () => {
    const habits = [habit('sun-morning', { id: 'a' }), habit('sun-morning', { id: 'b' })];
    expect(resolveSunHabitFusions(base({ habits })).map((f) => f.habitId)).toEqual(['a']);
  });

  it('exposes the session id so lead/end alerts stay untouched (only "start" is suppressed by callers)', () => {
    const fusions = resolveSunHabitFusions(base());
    expect(fusions.map((f) => f.sessionId)).toEqual(['morning']);
    // lead/end are keyed off the session list, never off fusions: other sessions are not reported as fused.
    expect(fusions.some((f) => f.sessionId === 'noon' || f.sessionId === 'evening')).toBe(false);
  });
});
