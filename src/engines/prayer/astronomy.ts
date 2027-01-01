import { DEFAULT_TZ } from './defaultTimeZone';
import { getDateIsoInTimeZone } from './formatting';
import { normalizeLead } from './prayerGuard';
import { isInSaudiArabia, twilightAngles, twilightHour, ummAlQuraIshaGapMin, UMM_AL_QURA_FAJR_ANGLE } from './prayerMethod';
import { solarDay } from './solarEvents';
import { getTimeZoneUtcOffsetHours } from './zoneOffset';

export { computeEventRangeInTimeZone, getTimeZoneOffsetString, getTimeZoneUtcOffsetHours } from './zoneOffset';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
import { GeoLocation, PrayerTimeItem } from '../../types/dayrhythm';
function julianDay(date: Date, timeZone?: string): number {
  let y = date.getFullYear();
  let m = date.getMonth() + 1;
  let d = date.getDate();
  if (timeZone) {
    try {
      const iso = getDateIsoInTimeZone(timeZone, date);
      const parts = iso.split('-').map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        [y, m, d] = parts;
      }
    } catch {
      // fallback to local calendar date
    }
  }
  let yr = y;
  let mo = m;
  if (mo <= 2) {
    yr -= 1;
    mo += 12;
  }
  const A = Math.floor(yr / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (yr + 4716)) + Math.floor(30.6001 * (mo + 1)) + d + B - 1524.5;
}

function getCairoUtcOffsetHours(date: Date = new Date()): number {
  return getTimeZoneUtcOffsetHours(DEFAULT_TZ, date);
}

/**
 * Offline Global Astronomical Prayer Engine
 * Default Authority: Egyptian General Authority of Survey (Fajr 19.5°, Isha 17.5°).
 * Inside Saudi Arabia: Umm al-Qura (18.5°, Isha 90 min after Maghrib, 120 in Ramadan).
 * High latitudes blend into the One-Seventh of Night rule (`prayerMethod.ts`), so nothing jumps.
 * Lead Time Rule: 0 minutes by default (exact Adhan), configurable in Settings.
 */
export function calculateEgyptianPrayerTimes(
  location: GeoLocation,
  date: Date = new Date(),
  adhanLeadMinutes = 0
): PrayerTimeItem[] {
  const lead = normalizeLead(adhanLeadMinutes);
  const effectiveTzOffset = location.timeZone
    ? getTimeZoneUtcOffsetHours(location.timeZone, date)
    : Number.isFinite(location.tzOffsetHours)
      ? location.tzOffsetHours
      : getCairoUtcOffsetHours(date);
  const sun = solarDay(julianDay(date, location.timeZone), location.lat, location.lng, effectiveTzOffset);
  const midday = sun.noon;

  // Standard (Shafi'i / Egyptian) Asr: the shadow is one object length longer than at noon.
  const asrAngle = (decl: number): number =>
    -Math.atan(1 / (1 + Math.tan(Math.abs(location.lat * DEG2RAD - decl)))) * RAD2DEG;

  const toMinutes = (hoursFloat: number): number => {
    const normalized = ((hoursFloat % 24) + 24) % 24;
    return Math.round(normalized * 60) % 1440;
  };

  const sunriseHour = sun.at(-1, 0.833) ?? midday - 6;
  const maghribHour = sun.at(1, 0.833) ?? midday + 6;
  const redSunHour = sun.at(1, -6) ?? Math.max(midday, maghribHour - 0.5);
  const nightDurationHours = ((sunriseHour + 24 - maghribHour) % 24) || 8;

  const saudi = isInSaudiArabia(location);
  const angles = saudi ? { fajr: UMM_AL_QURA_FAJR_ANGLE, isha: 0 } : twilightAngles(location.lat);
  const twilight = (side: -1 | 1, angle: number, seventh: number): number =>
    twilightHour(sun.at(side, angle), seventh, sun.midnightDepression(side), angle, location.lat);

  const fajrHour = twilight(-1, angles.fajr, sunriseHour - nightDurationHours / 7);
  const ishaHour = saudi ? null : twilight(1, angles.isha, maghribHour + nightDurationHours / 7);

  const fajrMin = toMinutes(fajrHour);
  const sunriseMin = toMinutes(sunriseHour);
  const dhuhrMin = (toMinutes(midday) + 1) % 1440;
  const asrMin = toMinutes(sun.at(1, asrAngle) ?? midday + 3.5);
  const redSunMin = toMinutes(redSunHour);
  const maghribMin = toMinutes(maghribHour);
  const ishaMin = ishaHour === null
    ? (maghribMin + ummAlQuraIshaGapMin(getDateIsoInTimeZone(location.timeZone || 'Asia/Riyadh', date))) % 1440
    : toMinutes(ishaHour);

  return [
    {
      id: 'fajr',
      nameAr: 'الفجر',
      nameEn: 'Fajr',
      emojiPair: '🕌 🌌',
      adhanMinutes: fajrMin,
      alarmMinutes: (fajrMin - lead + 1440) % 1440,
      isObligatory: true,
    },
    {
      id: 'sunrise',
      nameAr: 'الشروق',
      nameEn: 'Sunrise',
      emojiPair: '🌅 ☀️',
      adhanMinutes: sunriseMin,
      alarmMinutes: sunriseMin,
      isObligatory: false,
    },
    {
      id: 'dhuhr',
      nameAr: 'الظهر',
      nameEn: 'Dhuhr',
      emojiPair: '🕌 ☀️',
      adhanMinutes: dhuhrMin,
      alarmMinutes: (dhuhrMin - lead + 1440) % 1440,
      isObligatory: true,
    },
    {
      id: 'asr',
      nameAr: 'العصر',
      nameEn: 'Asr',
      emojiPair: '🕌 🌤️',
      adhanMinutes: asrMin,
      alarmMinutes: (asrMin - lead + 1440) % 1440,
      isObligatory: true,
    },
    {
      id: 'maghrib',
      nameAr: 'المغرب',
      nameEn: 'Maghrib',
      emojiPair: '🕌 🌆',
      adhanMinutes: maghribMin,
      alarmMinutes: (maghribMin - lead + 1440) % 1440,
      isObligatory: true,
      redSunMinutes: redSunMin,
    },
    {
      id: 'isha',
      nameAr: 'العشاء',
      nameEn: 'Isha',
      emojiPair: '🕌 🌃',
      adhanMinutes: ishaMin,
      alarmMinutes: (ishaMin - lead + 1440) % 1440,
      isObligatory: true,
    },
  ];
}

