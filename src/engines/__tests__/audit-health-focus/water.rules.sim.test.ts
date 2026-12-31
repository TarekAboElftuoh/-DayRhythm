/** Water settings, labels, undo and web/native parity. */
import { describe, expect, it, vi } from 'vitest';
import { buildWaterAlarms } from '../../../app/exactAlarms/medWaterAlarms';
import { checkWaterReminders } from '../../../app/reminderCheckers/hydrationMedCheckers';
import { resolveNextCup } from '../../../components/dashboard/hydration/cupState';
import { newestCupIndex } from '../../../ai/actions/hydration';
import { sanitizeLifeProfile } from '../../../firebase/profileSanitizers';
import { validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';
import { getLast7DayLabels } from '../../../utils/appHelpers/hydration';
import { addCupToDay, addDaysIso, emptyHydrationDay, toggleCupInDay } from '../../hydration/hydrationDays';
import { computeScientificHydration, DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import type { LifeProfile } from '../../../types/dayrhythm';
import { dayOf, TZ } from '../simulation/fixtures.test-helpers';

vi.mock('../../../hooks/useMedications', () => ({ MEDS_STORAGE_KEY: 'meds' }));

const patch = (raw: object, profile: LifeProfile = DEFAULT_LIFE_PROFILE) => validateAndNormalizeSettingsPatch(profile, raw as never, {} as never);

describe('water settings', () => {
  it('a personal target can go back to automatic, and stays there after sync', () => {
    const set = sanitizeLifeProfile({ ...DEFAULT_LIFE_PROFILE, ...patch({ dailyWaterTargetLiters: 3 }).profilePatch });
    expect(computeScientificHydration(set, false).activeTargetMl).toBe(3000);
    for (const auto of [{ dailyWaterTargetMl: null }, { dailyWaterTargetMl: 0 }, { dailyWaterTargetLiters: 0 }]) {
      const res = patch(auto, set);
      expect(res.errors).toEqual([]);
      // The handler validates the normalized patch a second time.
      expect(patch(res.normalizedPatch, set).profilePatch.dailyWaterTargetMl).toBe(0);
      const back = sanitizeLifeProfile({ ...set, ...res.profilePatch });
      expect(back.dailyWaterTargetMl).toBe(0);
      expect(computeScientificHydration(back, false)).toEqual(computeScientificHydration(DEFAULT_LIFE_PROFILE, false));
    }
  });

  it('refuses what the engine would silently change', () => {
    for (const raw of [{ dailyWaterTargetMl: 500 }, { dailyWaterTargetLiters: 10 }, { cupSizeMl: 50 }, { cupSizeMl: 2000 },
      { dailyWaterTargetMl: 8000, cupSizeMl: 100 }, { dailyWaterTargetMl: 'x' }]) {
      expect(patch(raw).errors, JSON.stringify(raw)).toHaveLength(1);
    }
    expect(patch({ dailyWaterTargetMl: 8000, cupSizeMl: 250 }).errors).toEqual([]);
    expect(patch({ cupSizeMl: 100 }, { ...DEFAULT_LIFE_PROFILE, dailyWaterTargetMl: 8000 }).errors).toHaveLength(1);
    expect(patch({ cupSizeMl: 100 }).errors).toEqual([]);
    expect(sanitizeLifeProfile({ ...DEFAULT_LIFE_PROFILE, cupSizeMl: 2000 }).cupSizeMl).toBe(1000);
  });

  it('broken saved body numbers still give a sane plan', () => {
    for (const bad of [NaN, null, undefined, 0, -5, Infinity, 'x']) for (const key of ['weightKg', 'heightCm', 'cupSizeMl', 'dailyWaterTargetMl']) {
      const h = computeScientificHydration(sanitizeLifeProfile({ ...DEFAULT_LIFE_PROFILE, [key]: bad } as never), false);
      expect(h.activeTargetMl, `${key}=${String(bad)}`).toBeGreaterThanOrEqual(900);
      expect(h.activeTargetMl).toBeLessThanOrEqual(8000);
    }
  });
});

describe('water day', () => {
  it('names the last seven days right through both clock changes', () => {
    const names = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    for (const at of ['2026-04-23T22:30:00Z', '2026-04-24T21:30:00Z', '2026-10-29T21:30:00Z', '2026-10-30T10:00:00Z']) {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date(at) });
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(at));
      const want = Array.from({ length: 6 }, (_, i) => names[new Date(`${addDaysIso(today, i - 6)}T00:00:00Z`).getUTCDay()]);
      expect(getLast7DayLabels(TZ), at).toEqual([...want, 'اليوم']);
      vi.useRealTimers();
    }
  });

  it('undo removes the cup logged last, wherever it landed', () => {
    const id = (ms: number, i: string) => `w_${(1.77e12 + ms).toString(36)}_${i}`;
    let day = emptyHydrationDay('2026-03-02', 'x', 4);
    day = toggleCupInDay(day, 0, id(1, 'c_0'));
    day = toggleCupInDay(day, 2, id(2, 'c_2'));
    day = addCupToDay(day, id(3, 'c_abc'));
    expect(day.slots).toEqual([true, true, true, false]);
    expect(newestCupIndex(day)).toBe(1);
    expect(newestCupIndex(addCupToDay(day, 'w_occ_water_4_2026-03-02_900', 3))).toBe(3);
    expect(newestCupIndex(emptyHydrationDay('2026-03-02', 'x', 4))).toBe(-1);
  });

  it('a calm day never offers a cup it keeps silent', () => {
    const { plan } = dayOf('2026-03-02');
    for (let now = 0; now < 1440; now += 5) {
      const next = resolveNextCup(plan.hydrationSlots, [], now, true);
      if (next.kind === 'next') expect(next.slot.cupIndex % 2, `${now}`).toBe(1);
    }
  });

  it('switching to fasting at 11:00 rings the same later cups on web and native', () => {
    const iso = '2026-12-16';
    const normal = dayOf(iso);
    const fast = dayOf(iso, { fastingDays: [normal.weekday] });
    const fired = { current: new Set<string>() };
    const run = (plan: typeof normal.plan, from: number, to: number) => {
      const rang: number[] = [];
      for (let min = from; min < to; min++) {
        checkWaterReminders({
          waterRemindersEnabled: true, hydrationToday: { slots: [], cupsLogged: 0 }, travelState: { active: false }, lowEnergyActive: false,
          dailyRhythmPlan: plan, firedReminderKeysRef: fired, triggerTaskAlert: () => { rang.push(min); return true; },
        } as never, { todayIso: iso, canFireScheduled: (_: string, at: number) => at === min } as never);
      }
      return rang;
    };
    const before = run(normal.plan, 0, 660);
    expect(before.length).toBeGreaterThan(2);
    const native = buildWaterAlarms({
      travelState: { active: false }, waterRemindersEnabled: true, hydrationToday: { slots: [], cupsLogged: 0 }, targetCups: 8,
      dailyRhythmPlan: fast.plan, todayCairoIso: iso,
    } as never, { nowMs: 660 * 60_000 - 1, snoozeMinutes: 5, todayW: 0, msForMinuteToday: (m) => m * 60_000 + 1_001, isSilencedAt: () => false })
      .map((a) => (a.triggerAtMs - 1_001) / 60_000);
    expect(native.length).toBeGreaterThan(2);
    expect(run(fast.plan, 660, 1440)).toEqual(native);
    // A plan that slips by ten minutes does not ring the same cups twice.
    fired.current.clear();
    const [first] = run(normal.plan, 0, normal.plan.hydrationSlots[0].timeMinutes + 1);
    const slipped = { ...normal.plan, hydrationSlots: normal.plan.hydrationSlots.map((s) => ({ ...s, timeMinutes: s.timeMinutes + 10 })) };
    expect(run(slipped, first + 1, first + 11)).toEqual([]);
  });
});
