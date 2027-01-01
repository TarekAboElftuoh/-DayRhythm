import { describe, expect, it } from 'vitest';
import type { LifeProfile } from '../../../types/dayrhythm';
import { sanitizeLifeProfile } from '../../../app/sanitizers';
import { validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';
import { getSpecialFastDay } from '../../prayerEngine';
import { weekdayOfIso } from '../../prayer/prayerWindows';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { buildDayContext } from '../../rhythm/dayContext';
import { computeAnnualSleepForecast } from '../../rhythm/forecastAndAlerts';
import { computeDailyRhythmPlan } from '../../rhythm/dailyPlan';
import { resolveDailyFasting } from '../../rhythm/dailyFasting';
import { CAIRO, CAPE_TOWN, datesOf, LONDON, SYDNEY } from './fixtures.test-helpers';

const planOn = (iso: string, patch: Partial<LifeProfile> = {}, location = CAIRO, decisions = {}) =>
  buildDayContext({
    iso, location, timeZone: location.timeZone!, specialFastDecisions: decisions,
    profile: { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [], ...patch },
  });

describe('sleep settings take effect', () => {
  it.each([CAIRO, CAPE_TOWN])('$id: a target under 4.5 h never adds a second long sleep', (loc) => {
    for (const target of [180, 240]) {
      const over = datesOf(2028).filter((_, i) => i % 7 === 0)
        .filter((iso) => planOn(iso, { sleepTargetMinutes: target }, loc).plan.totalSleepMin > target + 45);
      expect(over).toEqual([]);
    }
  }, 30_000);

  it('the wake lead moves the wake-up, survives the sanitizer and has a safe default', () => {
    const lead = (wakeLeadBeforeFajrMinutes?: number) => {
      const { plan } = planOn('2027-01-10', { wakeLeadBeforeFajrMinutes });
      return plan.tomorrowPrayers![0].adhanMinutes - plan.wakeMin;
    };
    expect([lead(), lead(40), lead(0), lead(Number.NaN), lead(999)]).toEqual([15, 40, 0, 15, 180]);
    expect(sanitizeLifeProfile({ wakeLeadBeforeFajrMinutes: 40 }).wakeLeadBeforeFajrMinutes).toBe(40);
  });

  it('refuses settings the plan cannot honour', () => {
    for (const patch of [{ fastingWhiteDays: true }, { sleepTargetMinutes: 800 }]) {
      expect(validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, patch).valid).toBe(false);
    }
    expect(sanitizeLifeProfile({ sleepTargetMinutes: 840 }).sleepTargetMinutes).toBe(720);
  });

  it('a fixed bedtime no longer exists: old saves load without it and a request changes nothing', () => {
    expect(sanitizeLifeProfile({ bedtime24: '22:30', weightKg: 80 } as never)).not.toHaveProperty('bedtime24');
    const asked = validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, { bedtime24: '22:30' });
    expect([asked.hasChanges, asked.diffs, asked.profilePatch]).toEqual([false, [], {}]);
    expect(asked.warnings.join()).toContain('bedtime24');
  });

  it('wind-down stays within an hour of a bedtime past midnight', () => {
    const { prayers, plan } = planOn('2027-01-10');
    const late = computeDailyRhythmPlan({ ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [] }, prayers, {
      todayIso: '2027-01-10', tomorrowIso: '2027-01-11', todayWeekday: 0, tomorrowWeekday: 1,
      tomorrowPrayers: plan.tomorrowPrayers, tomorrowExtraBusy: [[0, 59]],
    });
    expect(late.bedtimeMin).toBe(90);
    expect(late.seasonalSleep!.windDownStartMin).toBe(1440);
    const bad = datesOf(2028).filter((iso) => {
      const p = planOn(iso, {}, LONDON).plan;
      const bed = p.bedtimeMin <= p.wakeMin ? p.bedtimeMin + 1440 : p.bedtimeMin;
      return p.coreNightSleepMin > 0 && bed - p.seasonalSleep!.windDownStartMin > 120;
    });
    expect(bad).toEqual([]);
  }, 30_000);

  it('the annual forecast has its short night in summer on both hemispheres', () => {
    for (const loc of [CAIRO, SYDNEY]) {
      const f = computeAnnualSleepForecast(loc);
      expect(f.summerMinNightMin).toBeLessThan(f.winterMaxNightMin);
    }
  });
});

describe('fasting days', () => {
  it('a weekly fast never starts on Eid or Tashreeq, and the user can still choose to', () => {
    // 11 Dhu al-Hijja 1447 is a Thursday; 1 Shawwal 1451 is a Monday.
    for (const iso of ['2026-05-28', '2030-02-04']) {
      expect([1, 4]).toContain(weekdayOfIso(iso));
      expect(planOn(iso, { fastingDays: [1, 4] }).plan.isFastingToday).toBe(false);
    }
    const chosen = resolveDailyFasting({ ...DEFAULT_LIFE_PROFILE, fastingDays: [] }, {
      todayWeekday: 4, tomorrowWeekday: 5, todayIso: '2026-05-28', tomorrowIso: '2026-05-29', fastingOverride: 'fasting',
    });
    expect(chosen.isFastingToday).toBe(true);
    expect(planOn('2026-06-04', { fastingDays: [1, 4] }).plan.isFastingToday).toBe(true);
  });

  it("tonight's plan honours a no for tomorrow", () => {
    const eve = planOn('2026-06-24', { fastingDays: [4] }, CAIRO, { '2026-06-25': 'normal' }).plan;
    expect([eve.isFastingTomorrow, eve.suhoorStartMin]).toEqual([false, null]);
  });

  it('Ramadan is the same civil date in every zone', () => {
    const wrong = datesOf(2026).filter((iso) =>
      getSpecialFastDay(iso, 'Pacific/Auckland')?.id !== getSpecialFastDay(iso, 'Africa/Cairo')?.id);
    expect(wrong).toEqual([]);
    expect(getSpecialFastDay('2026-02-17', 'Pacific/Auckland')).toBeNull();
    expect(getSpecialFastDay('2026-02-18', 'Pacific/Auckland')?.id).toBe('ramadan');
  });
});
