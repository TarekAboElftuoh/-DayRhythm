import { LifeProfile } from '../../types/dayrhythm';
import { getSpecialFastDay } from '../prayerEngine';
import { isFastingDay } from './seasonalSleep';

export interface DailyFastingOptions {
  todayWeekday: number; // 0=Sun..6=Sat
  tomorrowWeekday: number;
  todayIso?: string;
  tomorrowIso?: string;
  timeZone?: string;
  fastingOverride?: 'auto' | 'fasting' | 'normal';
  /** The user's own answer for tomorrow; today's override never carries over. */
  fastingOverrideTomorrow?: 'auto' | 'fasting' | 'normal';
  /** Arabic name of a special fast today/tomorrow (Ramadan / White Days / Arafah / Ashura), if any. */
  specialFastTodayAr?: string | null;
  specialFastTomorrowAr?: string | null;
  /** The same for yesterday: it decides when last night's Fajr wake was. */
  specialFastYesterdayAr?: string | null;
  isWhiteDayToday?: boolean;
  isWhiteDayTomorrow?: boolean;
  isRamadanToday?: boolean;
  isRamadanTomorrow?: boolean;
}

const DAY_NAMES_AR: Record<number, string> = {
  0: 'الأحد',
  1: 'الإثنين',
  2: 'الثلاثاء',
  3: 'الأربعاء',
  4: 'الخميس',
  5: 'الجمعة',
  6: 'السبت',
};

/** Whether today / tomorrow are fasting days, and today's Arabic reason line. */
export function resolveDailyFasting(profile: LifeProfile, options: DailyFastingOptions) {
  const tz = options.timeZone ?? profile.currentTimeZone;
  const whiteDaysEnabled = false; // White Days: permanently off (no auto-activation, no prompt)
  const ramadanNameOnly = (iso?: string) => {
    const d = iso ? getSpecialFastDay(iso, tz) : null;
    return d?.id === 'ramadan' ? d.nameAr : null;
  };

  const rawSpecialToday =
    options.specialFastTodayAr !== undefined ? options.specialFastTodayAr : ramadanNameOnly(options.todayIso);
  const rawSpecialTomorrow =
    options.specialFastTomorrowAr !== undefined ? options.specialFastTomorrowAr : ramadanNameOnly(options.tomorrowIso);

  const resolvedSpecialToday =
    !whiteDaysEnabled && rawSpecialToday === 'الأيام البيض' ? null : rawSpecialToday;
  const resolvedSpecialTomorrow =
    !whiteDaysEnabled && rawSpecialTomorrow === 'الأيام البيض' ? null : rawSpecialTomorrow;

  const isRamadanToday = Boolean(
    options.isRamadanToday ??
      (resolvedSpecialToday === 'شهر رمضان' ||
        (options.todayIso ? getSpecialFastDay(options.todayIso, tz)?.id === 'ramadan' : false))
  );
  const isRamadanTomorrow = Boolean(
    options.isRamadanTomorrow ??
      (resolvedSpecialTomorrow === 'شهر رمضان' ||
        (options.tomorrowIso ? getSpecialFastDay(options.tomorrowIso, tz)?.id === 'ramadan' : false))
  );

  const todayInput = {
    weekday: options.todayWeekday,
    fastingDays: profile.fastingDays,
    dateIso: options.todayIso,
    timeZone: tz,
    specialFastAr: resolvedSpecialToday,
    isWhiteDay: options.isWhiteDayToday,
    isRamadan: isRamadanToday,
    whiteDaysEnabled,
  };
  const autoFastToday = isFastingDay(todayInput);
  const isFastingToday = isFastingDay({ ...todayInput, fastingOverride: options.fastingOverride });

  const isFastingTomorrow = isFastingDay({
    weekday: options.tomorrowWeekday,
    fastingDays: profile.fastingDays,
    dateIso: options.tomorrowIso,
    timeZone: tz,
    specialFastAr: resolvedSpecialTomorrow,
    isWhiteDay: options.isWhiteDayTomorrow,
    isRamadan: isRamadanTomorrow,
    whiteDaysEnabled,
    fastingOverride: options.fastingOverrideTomorrow,
  });

  const fastingReasonAr = isFastingToday
    ? options.fastingOverride === 'fasting' && !autoFastToday
      ? 'صيام إضافي مفعّل لليوم'
      : isRamadanToday
        ? 'صيام شهر رمضان'
        : options.isWhiteDayToday && whiteDaysEnabled
          ? 'صيام الأيام البيض'
          : resolvedSpecialToday
            ? `صيام ${resolvedSpecialToday}`
            : `صيام تلقائي (${DAY_NAMES_AR[options.todayWeekday] ?? 'اليوم'})`
    : options.fastingOverride === 'normal' && autoFastToday
      ? 'إفطار مستثنى لليوم'
      : 'يوم عادي';

  return { isFastingToday, isFastingTomorrow, isRamadanToday, isRamadanTomorrow, fastingReasonAr, autoFastToday };
}

/** Yesterday as its own morning saw it; today's manual toggle never reaches back. */
export function yesterdayFasting(profile: LifeProfile, options: DailyFastingOptions) {
  const iso = options.todayIso
    ? new Date(Date.parse(`${options.todayIso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
    : undefined;
  const weekday = (options.todayWeekday + 6) % 7;
  const { isFastingToday, isRamadanToday } = resolveDailyFasting(profile, {
    todayWeekday: weekday, tomorrowWeekday: options.todayWeekday, todayIso: iso, timeZone: options.timeZone,
    specialFastTodayAr: options.specialFastYesterdayAr,
  });
  return { isFastingYesterday: isFastingToday, isRamadanYesterday: isRamadanToday };
}
