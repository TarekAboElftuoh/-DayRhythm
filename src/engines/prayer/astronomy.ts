import { DEFAULT_TZ } from './defaultTimeZone';
import { getDateIsoInTimeZone } from './formatting';
import { normalizeLead } from './prayerGuard';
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

function fixAngle(angle: number): number {
  let a = angle - 360 * Math.floor(angle / 360);
  if (a < 0) a += 360;
  return a;
}

function getCairoUtcOffsetHours(date: Date = new Date()): number {
  return getTimeZoneUtcOffsetHours(DEFAULT_TZ, date);
}

/**
 * Offline Global Astronomical Prayer Engine
 * Default Authority: Egyptian General Authority of Survey (Fajr 19.5°, Isha 17.5°).
 * High-Latitude Protection: Uses One-Seventh of Night rule automatically when travelling
 * to northern latitudes (e.g., Europe/North America in summer) so Fajr & Isha never break.
 * Lead Time Rule: 0 minutes by default (exact Adhan), configurable in Settings.
 */
export function calculateEgyptianPrayerTimes(
  location: GeoLocation,
  date: Date = new Date(),
  adhanLeadMinutes = 0
): PrayerTimeItem[] {
  const lead = normalizeLead(adhanLeadMinutes);
  const jd = julianDay(date, location.timeZone) - location.lng / (15 * 24);
  const D = jd - 2451545.0;

  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * Math.sin(g * DEG2RAD) + 0.02 * Math.sin(2 * g * DEG2RAD));
  const e = 23.439 - 0.00000036 * D;

  const sinDecl = Math.sin(e * DEG2RAD) * Math.sin(L * DEG2RAD);
  const decl = Math.asin(sinDecl);

  const RA =
    (Math.atan2(Math.cos(e * DEG2RAD) * Math.sin(L * DEG2RAD), Math.cos(L * DEG2RAD)) * RAD2DEG) /
    15;
  const eqt = q / 15 - fixAngle(RA * 15) / 15;

  const effectiveTzOffset = location.timeZone
    ? getTimeZoneUtcOffsetHours(location.timeZone, date)
    : Number.isFinite(location.tzOffsetHours)
      ? location.tzOffsetHours
      : getCairoUtcOffsetHours(date);
  const midday = 12 + effectiveTzOffset - location.lng / 15 - eqt;

  const rawRatioForAngle = (angleDeg: number): number => {
    const num = -Math.sin(angleDeg * DEG2RAD) - Math.sin(location.lat * DEG2RAD) * Math.sin(decl);
    const den = Math.cos(location.lat * DEG2RAD) * Math.cos(decl);
    return num / den;
  };

  const hourAngleForAngle = (angleDeg: number): number | null => {
    const ratio = rawRatioForAngle(angleDeg);
    if (ratio < -1 || ratio > 1 || Number.isNaN(ratio)) return null;
    return (Math.acos(ratio) * RAD2DEG) / 15;
  };

  const asrHourAngle = (): number => {
    const factor = 1; // Shafi/Standard Egyptian
    const angle =
      -Math.atan(1 / (factor + Math.tan(Math.abs(location.lat * DEG2RAD - decl)))) * RAD2DEG;
    const ha = hourAngleForAngle(angle);
    return ha ?? 3.5;
  };

  const toMinutes = (hoursFloat: number): number => {
    const normalized = ((hoursFloat % 24) + 24) % 24;
    return Math.round(normalized * 60) % 1440;
  };

  const sunriseHa = hourAngleForAngle(0.833) ?? 6;
  const sunriseHour = midday - sunriseHa;
  const redSunHa = hourAngleForAngle(-6) ?? Math.max(0, sunriseHa - 0.5);
  const redSunHour = midday + redSunHa;
  const maghribHour = midday + sunriseHa;
  const nightDurationHours = ((sunriseHour + 24 - maghribHour) % 24) || 8;

  // Use Egyptian angles (19.5°/17.5°) for Egypt & standard latitudes, 18°/17° or 1/7th night for high latitudes
  const isHighLatitude = Math.abs(location.lat) >= 48;
  const fajrAngle = isHighLatitude ? 18 : 19.5;
  const ishaAngle = isHighLatitude ? 17 : 17.5;

  const fajrHa = hourAngleForAngle(fajrAngle);
  const ishaHa = hourAngleForAngle(ishaAngle);

  const fajrHour = fajrHa !== null ? midday - fajrHa : sunriseHour - nightDurationHours / 7;
  const ishaHour = ishaHa !== null ? midday + ishaHa : maghribHour + nightDurationHours / 7;

  const fajrMin = toMinutes(fajrHour);
  const sunriseMin = toMinutes(sunriseHour);
  const dhuhrMin = (toMinutes(midday) + 1) % 1440;
  const asrMin = toMinutes(midday + asrHourAngle());
  const redSunMin = toMinutes(redSunHour);
  const maghribMin = toMinutes(maghribHour);
  const ishaMin = toMinutes(ishaHour);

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

