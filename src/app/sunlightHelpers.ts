import type { SunlightSessionId, SunlightSettings, WeatherHydrationInfo } from '../types/dayrhythm';
import { computeDailySunlightSessions, isSunBlockedByCloud, type ComputedSunlightSession } from '../engines/sunlightEngine';
import type { MinuteBlock } from '../engines/sunlight/hardBlockShift';
import type { PrayerTimeEntry } from './buildExactAlarms';

export { sanitizeSunlightSettings, SUNLIGHT_SETTINGS_STORAGE_KEY } from '../engines/sunlight/sunlightSettings';

export function computeSunlightSessionsWithCloud(
  prayers: PrayerTimeEntry[],
  weatherInfo: WeatherHydrationInfo | null,
  sunlightSettings: SunlightSettings,
  nowTickMin: number,
  sunlightSnooze: { dateKey: string; offsets: Record<SunlightSessionId, number> },
  todayCairoIso: string,
  hardBlocks?: MinuteBlock[],
  /** Nap and rest: a snoozed session must end 5 min before the next one. */
  recoveryBlocks: MinuteBlock[] = [],
  lat?: number
): ComputedSunlightSession[] {
  const base = computeDailySunlightSessions(prayers, weatherInfo, sunlightSettings, nowTickMin, hardBlocks, todayCairoIso, lat);
  const activeOffsets = sunlightSnooze.dateKey === todayCairoIso ? sunlightSnooze.offsets : null;
  const hourlyList = Array.isArray(weatherInfo?.hourly) ? weatherInfo.hourly : [];
  return base.map((s) => {
    const snoozeMin = activeOffsets ? activeOffsets[s.id] ?? 0 : 0;
    const startMinutes = s.startMinutes + snoozeMin;
    const endMinutes = s.endMinutes + snoozeMin;
    // A snoozed session is already due: its reminder is the start itself.
    const leadMinutes = snoozeMin > 0 ? 0 : s.leadMinutes;
    const alertMinutes = Math.max(0, startMinutes - leadMinutes);
    const nextSleep = Math.min(...recoveryBlocks.map(([start]) => start).filter((start) => start >= startMinutes));
    const canSnooze = Math.max(nowTickMin, startMinutes) + 5 + s.durationMinutes <= Math.min(s.windowEndMinutes, nextSleep - 5);

    const startH = Math.max(0, Math.min(23, Math.floor(startMinutes / 60)));
    const lastH = Math.max(startH, Math.min(23, Math.floor((s.windowEndMinutes - s.durationMinutes) / 60)));
    // Keep the cloud forecast on the session for advisory copy.
    let isCloudBlocked = hourlyList.length > 0;
    for (let hour = startH; isCloudBlocked && hour <= lastH; hour++) {
      const pt = hourlyList.find((h) => h.hour === hour);
      isCloudBlocked = pt !== undefined && isSunBlockedByCloud(pt.cloudCover, pt.uvIndex, s.id);
    }

    const matchedHourly =
      hourlyList.find((h) => h.hour === startH) ??
      hourlyList.find((h) => Math.abs(h.hour - startH) <= 1) ??
      null;
    const cloudNoteAr = isCloudBlocked
      ? nowTickMin >= startMinutes && nowTickMin < endMinutes
        ? '☁️ غيوم كثيفة — لا توجد أشعة الآن'
        : '☁️ توقع غيوم كثيفة في وقت الجلسة'
      : null;

    return {
      ...s,
      startMinutes,
      endMinutes,
      snoozeMin,
      leadMinutes,
      alertMinutes,
      canSnooze,
      isCloudBlocked,
      cloudNoteAr,
      cloudCover: matchedHourly?.cloudCover ?? s.cloudCover,
    };
  });
}
