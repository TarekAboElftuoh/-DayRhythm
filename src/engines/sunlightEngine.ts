import {
  DEFAULT_SUNLIGHT_SETTINGS,
  HourlyWeatherPoint,
  PrayerTimeItem,
  SunlightSessionId,
  SunlightSettings,
  WeatherHydrationInfo,
} from '../types/dayrhythm';
import { estimateSeasonalNoonUv, noonSunElevation } from './sunlight/seasonalUv';
import { findFlexibleSessionSlot, type MinuteBlock } from './sunlight/hardBlockShift';
import { eveningSunStartMin } from './sunlight/sunlightTimelineBlocks';
import { burnSafeMinutes, sunAlertMinute } from './sunlight/sunSafety';

export interface SunlightZoneBounds {
  minUseful: number;
  optimal: number;
  maxUseful: number;
  maxSafe: number;
}

export interface ComputedSunlightSession {
  id: SunlightSessionId;
  enabled: boolean;
  labelAr: string;
  emoji: string;
  descAr: string;
  startMinutes: number;
  endMinutes: number;
  windowEndMinutes: number;
  /** Today's snooze already included in startMinutes / endMinutes. */
  snoozeMin?: number;
  alertMinutes: number;
  durationMinutes: number;
  leadMinutes: number;
  isCloudBlocked: boolean;
  cloudNoteAr: string | null;
  canSnooze: boolean;
  zones: SunlightZoneBounds;
  uvIndex: number;
  cloudCover: number;
  tempC: number;
}

const SESSION_ZONES: Record<SunlightSessionId, SunlightZoneBounds> = {
  morning: { minUseful: 5, optimal: 12, maxUseful: 18, maxSafe: 20 },
  noon: { minUseful: 5, optimal: 15, maxUseful: 25, maxSafe: 30 },
  evening: { minUseful: 5, optimal: 15, maxUseful: 20, maxSafe: 25 },
};

const SKIN_TONE_MULTIPLIER: Record<SunlightSettings['skinTone'], number> = {
  fair: 0.7,
  wheat: 1.0,
  dark: 1.4,
};

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Total cloud % alone over-flags; require heavy cover, or moderate cover with weak UV. */
export function isSunBlockedByCloud(cloudCover: number, uvIndex: number, session: SunlightSessionId): boolean {
  if (cloudCover >= 85) return true;
  if (cloudCover < 60) return false;
  return session === 'noon' ? uvIndex > 0 && uvIndex < 3 : true;
}

function findHourlyWeather(
  weatherInfo: WeatherHydrationInfo | null,
  targetMinutes: number
): HourlyWeatherPoint | null {
  const hourly = weatherInfo?.hourly;
  if (!Array.isArray(hourly) || hourly.length === 0) return null;
  const targetHour = Math.max(0, Math.min(23, Math.floor(targetMinutes / 60)));
  return (
    hourly.find((h) => h.hour === targetHour) ??
    hourly.reduce((best, cur) =>
      Math.abs(cur.hour - targetHour) < Math.abs(best.hour - targetHour) ? cur : best
    )
  );
}

function computeNoonAutoMinutes(
  uvIndex: number,
  tempC: number,
  settings: SunlightSettings,
  zones: SunlightZoneBounds
): number {
  const safeUv = Math.max(2, uvIndex);
  const baseMinutes = 75 / safeUv;
  const skinMult = SKIN_TONE_MULTIPLIER[settings.skinTone] ?? 1.0;
  const resolvedExposure =
    settings.exposureMode === 'auto'
      ? tempC < 20
        ? 'face_hands'
        : 'arms_light'
      : settings.exposureMode;
  const exposureMult = resolvedExposure === 'face_hands' ? 1.3 : 1.0;

  return clampInt(baseMinutes * skinMult * exposureMult, zones.minUseful, zones.maxSafe);
}

export function computeDailySunlightSessions(
  prayerTimes: PrayerTimeItem[],
  weatherInfo: WeatherHydrationInfo | null,
  settings: SunlightSettings = DEFAULT_SUNLIGHT_SETTINGS,
  nowMinutes: number = 0,
  hardBlocks?: MinuteBlock[],
  dateIso?: string,
  lat?: number
): ComputedSunlightSession[] {
  const sunrise = prayerTimes.find((p) => p.id === 'sunrise');
  const dhuhr = prayerTimes.find((p) => p.id === 'dhuhr');
  const maghrib = prayerTimes.find((p) => p.id === 'maghrib');

  const sunriseMin = sunrise?.adhanMinutes ?? 6 * 60;
  const dhuhrMin = dhuhr?.adhanMinutes ?? 12 * 60;
  // A far-north sunset after midnight is still this evening's.
  const rawMaghrib = maghrib?.adhanMinutes ?? 18 * 60;
  const maghribMin = rawMaghrib < sunriseMin ? rawMaghrib + 1440 : rawMaghrib;
  // Polar night: the prayer times are placeholders and there is no sun to sit in.
  const sunRises = !dateIso || lat === undefined || noonSunElevation(dateIso, lat) > 0;
  const redSunMin = eveningSunStartMin(maghribMin);

  const leadMinutes = Math.max(0, Math.round(settings.leadMinutes ?? 2));
  const fallbackTemp = weatherInfo?.currentTempC ?? 24;

  const defs: Array<{
    id: SunlightSessionId;
    startMinutes: number;
    windowEndMinutes: number;
    capAtMaghrib?: boolean;
  }> = [
    {
      id: 'morning',
      startMinutes: sunriseMin + 15,
      windowEndMinutes: sunriseMin + 75,
    },
    {
      id: 'noon',
      startMinutes: dhuhrMin,
      windowEndMinutes: Math.max(dhuhrMin, Math.min(dhuhrMin + 180, redSunMin - 1)),
    },
    {
      id: 'evening',
      startMinutes: redSunMin,
      windowEndMinutes: maghribMin - 5,
      capAtMaghrib: true,
    },
  ];

  return defs.map((def) => {
    const cfg = settings.sessions[def.id] ?? DEFAULT_SUNLIGHT_SETTINGS.sessions[def.id];
    const zones = SESSION_ZONES[def.id];
    const hourPoint = findHourlyWeather(weatherInfo, def.startMinutes);

    const cloudCover = hourPoint?.cloudCover ?? 0;
    const tempC = hourPoint?.tempC ?? fallbackTemp;
    const uvIndex =
      hourPoint && hourPoint.uvIndex > 0
        ? hourPoint.uvIndex
        : def.id === 'noon'
          ? estimateSeasonalNoonUv(dateIso, lat)
          : 1;

    let durationMinutes: number;
    if (cfg.autoDuration) {
      if (def.id === 'noon') {
        durationMinutes = computeNoonAutoMinutes(uvIndex, tempC, settings, zones);
      } else {
        const gentleShift = cloudCover >= 45 && cloudCover < 75 ? 2 : 0;
        durationMinutes = clampInt(zones.optimal + gentleShift, zones.minUseful, zones.maxSafe);
      }
    } else {
      durationMinutes = clampInt(cfg.customMinutes, zones.minUseful, zones.maxSafe);
    }

    if (def.capAtMaghrib) {
      const maxBeforeMaghrib = Math.max(1, maghribMin - 5 - def.startMinutes);
      durationMinutes = Math.min(durationMinutes, maxBeforeMaghrib);
    }

    let sessionStart = def.startMinutes;
    if (def.id === 'noon' && hardBlocks) {
      const shift = findFlexibleSessionSlot(
        def.startMinutes,
        durationMinutes,
        dhuhrMin - 60,
        def.windowEndMinutes,
        hardBlocks
      );
      if (!shift.conflict) {
        sessionStart = shift.start;
        durationMinutes = shift.dur;
      }
    }
    // The sun may be stronger where the session landed than at Dhuhr: the strongest hour sets the limit.
    let sessionUv = uvIndex;
    if (def.id === 'noon' && hourPoint) {
      for (let t = sessionStart; t < sessionStart + durationMinutes; t += 1) {
        sessionUv = Math.max(sessionUv, findHourlyWeather(weatherInfo, t)?.uvIndex ?? 0);
      }
      if (cfg.autoDuration) durationMinutes = Math.min(durationMinutes, computeNoonAutoMinutes(sessionUv, tempC, settings, zones));
    }
    // A hand-set noon length is kept up to the point where the skin would burn.
    if (def.id === 'noon' && !cfg.autoDuration) {
      const skinRatio = (SKIN_TONE_MULTIPLIER[settings.skinTone] ?? 1) / SKIN_TONE_MULTIPLIER.fair;
      durationMinutes = Math.min(durationMinutes, burnSafeMinutes(sessionUv, skinRatio));
    }

    const endMinutes = sessionStart + durationMinutes;
    const alertMinutes = sunAlertMinute(sessionStart, leadMinutes, hardBlocks);
    const isCloudBlocked = hourPoint ? isSunBlockedByCloud(cloudCover, hourPoint.uvIndex, def.id) : false;
    const cloudNoteAr = isCloudBlocked ? '☁️ غيوم كثيفة — لا توجد أشعة الآن' : null;
    const canSnooze = nowMinutes + 5 + durationMinutes <= def.windowEndMinutes;

    return {
      id: def.id,
      enabled: settings.enabled && cfg.enabled && sunRises,
      labelAr: cfg.labelAr,
      emoji: cfg.emoji,
      descAr: cfg.descAr,
      startMinutes: sessionStart,
      endMinutes,
      windowEndMinutes: def.windowEndMinutes,
      alertMinutes,
      durationMinutes,
      leadMinutes: sessionStart - alertMinutes,
      isCloudBlocked,
      cloudNoteAr,
      canSnooze,
      zones,
      uvIndex: sessionUv,
      cloudCover,
      tempC,
    };
  });
}
