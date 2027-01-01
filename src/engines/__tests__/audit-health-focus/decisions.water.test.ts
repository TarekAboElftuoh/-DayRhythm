/** Failing-first tests for Track 2 Hydration: Decision #14, mid-day cup size, cup-cap, tomorrow heat bonus, Iftar label, dead fastingWhiteDays. */
import { describe, expect, it } from 'vitest';
import { addCupToDay, emptyHydrationDay, loggedHydrationMl, toggleCupInDay } from '../../hydration/hydrationDays';
import { minCupSizeForProfile } from '../../rhythm/constants';
import { buildSystemBackgroundBlocks } from '../../rhythm/timelineSystemBlocks';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';
import { migrateAppState } from '../../../utils/schemaMigration';
import { computeDailyRhythmPlan } from '../../rhythm/dailyPlan';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { dayOf } from '../simulation/fixtures.test-helpers';

const CAIRO = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: 'Africa/Cairo' };

describe('Hydration: mid-day cup size change', () => {
  it('does not retroactively re-price cups already logged today when cupSizeMl changes mid-day', () => {
    let day = emptyHydrationDay('2026-04-10', 'الجمعة', 8);
    day = addCupToDay(day, 'op1', 0, 250);
    day = addCupToDay(day, 'op2', 1, 250);
    day = addCupToDay(day, 'op3', 2, 250);
    expect(loggedHydrationMl(day, 250)).toBe(750);
    // User raises cup size to 500 ml mid-day: existing 3 cups remain 750 ml.
    expect(loggedHydrationMl(day, 500)).toBe(750);
    // Logging a 4th cup at 500 ml adds 500 ml -> 1250 ml.
    day = addCupToDay(day, 'op4', 3, 500);
    expect(loggedHydrationMl(day, 500)).toBe(1250);
    // Toggling off cup 0 (250 ml) removes 250 ml -> 1000 ml.
    day = toggleCupInDay(day, 0, 'op5', 500);
    expect(loggedHydrationMl(day, 500)).toBe(1000);
  });

  it('stays backward-compatible with legacy days that have no slotCupMl', () => {
    const legacy = { dateKey: '2026-04-10', labelAr: 'الجمعة', cupsLogged: 3, targetCups: 8, slots: [true, true, true, false, false, false, false, false] };
    expect(loggedHydrationMl(legacy, 250)).toBe(750);
  });
});

describe('Hydration: 40-cup cap parity between Settings and Assistant', () => {
  it('computes minimum safe cup size for explicit and heavy automatic targets', () => {
    expect(minCupSizeForProfile({ dailyWaterTargetMl: 6000, weightKg: 75, heightCm: 175 })).toBe(150);
    expect(minCupSizeForProfile({ dailyWaterTargetMl: 0, weightKg: 150, heightCm: 185 })).toBeGreaterThan(100);
  });

  it('rejects shrinking cupSizeMl when automatic target would silently be cut at 40 cups', () => {
    const res = validateAndNormalizeSettingsPatch(
      { ...DEFAULT_LIFE_PROFILE, weightKg: 150, heightCm: 185, cupSizeMl: 250, dailyWaterTargetMl: 0 },
      { cupSizeMl: 100 }
    );
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });
});

describe('Hydration: tomorrow native water alarms heat bonus & Iftar timeline label', () => {
  it('includes heatBonusMl when queuing tomorrow alarm horizon', () => {
    const { plan, prayers, profile } = dayOf('2026-07-15');
    const hotPlan = { ...plan, heatBonusMl: 600 };
    const base = {
      todayCairoIso: '2026-07-15',
      activeTimeZone: 'Africa/Cairo',
      location: CAIRO,
      lifeProfile: profile,
      travelState: { active: false, location: CAIRO, distanceKm: 0, durationMode: 'until_return' as const, postponedTaskIds: [], enabledWorkTaskIds: [] },
      prayers,
      medications: [],
      habits: [],
      allDayTasks: [],
      calendarEvents: [],
    };
    const withoutHeat = buildAlarmHorizon({ ...base, dailyRhythmPlan: { ...plan, heatBonusMl: 0 } });
    const withHeat = buildAlarmHorizon({ ...base, dailyRhythmPlan: hotPlan });
    expect(withHeat.tomorrow.plan.heatBonusMl).toBeGreaterThan(0);
    expect(withHeat.tomorrow.plan.hydrationSlots.length).toBeGreaterThan(withoutHeat.tomorrow.plan.hydrationSlots.length);
  });

  it('timelineSystemBlocks labels the silent Iftar cup as كوب الإفطار, not كوب الاستيقاظ', () => {
    const { plan, prayers, profile } = dayOf('2026-04-10', { fastingDays: [5] });
    const withElectrolyteIftar = {
      ...plan,
      hydrationSlots: [
        { cupIndex: 1, timeMinutes: plan.maghribMin + 10, windowAr: 'عند الإفطار', kind: 'wake_electrolyte' as const, noteAr: 'تعويض السوائل', silent: true },
      ],
    };
    const blocks = buildSystemBackgroundBlocks(prayers, withElectrolyteIftar, [], [], 5, [], { dateIso: '2026-04-10', profile });
    const iftarBlock = blocks.find((b) => b.id === 'water_cup_1');
    expect(iftarBlock?.titleAr).toBe('كوب الإفطار');
  });
});

describe('Decision #14: short fasting night water floor & dead fastingWhiteDays removal', () => {
  it('keeps safe hourly pacing cap and flags hydrationBelowFastingFloor when eating window cannot fit 1400 ml', () => {
    const { prayers, profile } = dayOf('2026-06-21');
    const shortNightProfile = { ...profile, cupSizeMl: 250, sleepTargetMinutes: 540, wakeLeadBeforeFajrMinutes: 15, suhoorLeadMinutes: 20 };
    const plan = computeDailyRhythmPlan(shortNightProfile, prayers, {
      todayWeekday: 0,
      tomorrowWeekday: 1,
      todayIso: '2026-06-21',
      tomorrowIso: '2026-06-22',
      timeZone: 'Africa/Cairo',
      fastingOverride: 'fasting',
      // Force very early bedtime (20:30) right after Maghrib (~19:55) so safe hourly cap cannot fit 1400 ml
      extraBusy: [[20 * 60 + 30, 23 * 60 + 55]],
    });
    // Even if window is short, scheduled ml respects hourly cap; if < 1400 ml, flag is true.
    const scheduledMl = plan.hydrationSlots.length * plan.cupSizeMl;
    if (scheduledMl < 1400) {
      expect(plan.hydrationBelowFastingFloor).toBe(true);
    } else {
      // Force direct short-night check with tight bedtime via explicit short bedtime24
      const tight = computeDailyRhythmPlan({ ...shortNightProfile, bedtime24: '20:40' }, prayers, {
        todayWeekday: 0, tomorrowWeekday: 1, todayIso: '2026-06-21', tomorrowIso: '2026-06-22',
        timeZone: 'Africa/Cairo', fastingOverride: 'fasting',
      });
      expect(tight.hydrationSlots.length * tight.cupSizeMl).toBeLessThan(1400);
      expect(tight.hydrationBelowFastingFloor).toBe(true);
    }
  });

  it('ignores legacy fastingWhiteDays safely on migration without emitting dead field', () => {
    const { whiteDaysEnabled: _w, ...legacyBase } = DEFAULT_LIFE_PROFILE;
    const migrated = migrateAppState({ lifeProfile: { ...legacyBase, fastingWhiteDays: true } });
    expect('fastingWhiteDays' in migrated.lifeProfile).toBe(false);
    expect(migrated.lifeProfile.whiteDaysEnabled).toBe(true);
  });
});
