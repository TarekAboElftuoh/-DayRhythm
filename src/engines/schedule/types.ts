import { PrayerTimeItem } from '../../types/dayrhythm';
import { FRIDAY_WEEKDAY, resolvePrayerWindows, type PrayerWindowProfile } from '../prayer/prayerWindows';

export const hm = (h: number, m: number) => h * 60 + m;

export interface ScheduleBuildOptions {
  isFriday?: boolean;
  includeBiweeklyPcCleanup?: boolean;
  /** Real weekday (0=Sun) of the built day; decides Jumu'ah, unlike the isFriday rituals toggle. */
  weekday?: number;
  prayerProfile?: PrayerWindowProfile;
}

export interface AlarmTimes {
  fajrAlarm: number;
  dhuhrAlarm: number;
  asrAlarm: number;
  maghribAlarm: number;
  ishaAlarm: number;
  isFriday: boolean;
  includeBiweeklyPcCleanup: boolean;
  isJumuah: boolean;
  /** Prayer block lengths measured from the alarm minute to the prayer window end. */
  blockMin: Record<PrayerTimeItem['id'], number>;
}

export function extractAlarmTimes(
  prayers: PrayerTimeItem[],
  options: ScheduleBuildOptions = {}
): AlarmTimes {
  const byId = Object.fromEntries(prayers.map((p) => [p.id, p])) as Record<
    PrayerTimeItem['id'],
    PrayerTimeItem
  >;
  const weekday = options.weekday ?? new Date().getDay();
  const blockMin = Object.fromEntries(
    resolvePrayerWindows(prayers, options.prayerProfile, weekday).map((w) => [
      w.prayer.id,
      w.prayer.adhanMinutes + w.durationMin - w.prayer.alarmMinutes,
    ])
  ) as AlarmTimes['blockMin'];
  return {
    isJumuah: weekday === FRIDAY_WEEKDAY,
    blockMin,
    fajrAlarm: byId.fajr.alarmMinutes,
    dhuhrAlarm: byId.dhuhr.alarmMinutes,
    asrAlarm: byId.asr.alarmMinutes,
    maghribAlarm: byId.maghrib.alarmMinutes,
    ishaAlarm: byId.isha.alarmMinutes,
    isFriday: options.isFriday ?? new Date().getDay() === 5,
    includeBiweeklyPcCleanup: options.includeBiweeklyPcCleanup ?? true,
  };
}
