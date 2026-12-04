import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, HabitSunSessions, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, GoogleTaskItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, WeatherHydrationInfo,
} from '../../types/dayrhythm';
import { parseTime24Minutes } from './freeWindows';
import { dayDawnMin, pushPastDawnBlocks } from './dawnGuard';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import { FRIDAY_WEEKDAY, resolvePrayerWindow } from '../prayer/prayerWindows';
import { getSunAnchorWindow, isSunAnchor, SUN_WINDOW_NAME_AR, isSunEndAnchor } from './sunAnchors';

export const DYNAMIC_HABIT_ANCHOR_LABELS: Record<
  DynamicHabitAnchor,
  { labelAr: string; labelEn: string; emoji: string }
> = {
  'after-wake': { labelAr: 'أول ما أصحى', labelEn: 'After Wake', emoji: '⏰' },
  'before-sleep': { labelAr: 'قبل النوم', labelEn: 'Before Sleep', emoji: '😴' },
  'after-fajr': { labelAr: 'بعد الفجر', labelEn: 'After Fajr', emoji: '🌌' },
  'sunrise-light': { labelAr: 'ضوء الشروق', labelEn: 'Sunrise Light', emoji: '🌅' },
  'duha': { labelAr: 'الضحى', labelEn: 'Duha', emoji: '☀️' },
  'after-dhuhr': { labelAr: 'بعد الظهر', labelEn: 'After Dhuhr', emoji: '🕌' },
  'after-asr': { labelAr: 'بعد العصر', labelEn: 'After Asr', emoji: '🌤️' },
  'pre-maghrib': { labelAr: 'قبل المغرب', labelEn: 'Pre-Maghrib', emoji: '🌇' },
  'after-maghrib': { labelAr: 'بعد المغرب', labelEn: 'After Maghrib', emoji: '🌆' },
  'after-isha': { labelAr: 'بعد العشاء', labelEn: 'After Isha', emoji: '🌙' },
  'sun-morning': { labelAr: SUN_WINDOW_NAME_AR['sun-morning'], labelEn: 'Morning Sun', emoji: '🌞' },
  'sun-noon': { labelAr: SUN_WINDOW_NAME_AR['sun-noon'], labelEn: 'Noon Sun', emoji: '☀️' },
  'sun-evening': { labelAr: SUN_WINDOW_NAME_AR['sun-evening'], labelEn: 'Evening Sun', emoji: '🌇' },
  'sun-morning-end': { labelAr: `نهاية ${SUN_WINDOW_NAME_AR['sun-morning']}`, labelEn: 'Morning Sun End', emoji: '🌞' },
  'sun-noon-end': { labelAr: `نهاية ${SUN_WINDOW_NAME_AR['sun-noon']}`, labelEn: 'Noon Sun End', emoji: '☀️' },
  'sun-evening-end': { labelAr: `نهاية ${SUN_WINDOW_NAME_AR['sun-evening']}`, labelEn: 'Evening Sun End', emoji: '🌇' },
  'any-free-slot': { labelAr: 'أي وقت فاضي', labelEn: 'Any Free Slot', emoji: '✨' },
};

export interface ResolveHabitsForDayInput {
  habits: DynamicHabit[];
  /** Habits paused by Travel Mode: listed as not due and never claim a free window. */
  pausedHabitIds?: ReadonlySet<string>;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  freeWindows?: FreeWindow[];
  profile?: LifeProfile;
  occupiedBlocks?: ScheduleBlock[];
  calendarEvents?: GoogleCalendarEventItem[];
  todayIso: string;
  weekday?: number;
  timeZone?: string;
  /** Computed sun sessions; powers sun-morning / sun-noon / sun-evening anchors. */
  sunSessions?: HabitSunSessions;
}

export function resolveWeekdayFromIso(todayIso: string): number | null {
  const m = todayIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  return Number.isNaN(d.getTime()) ? null : d.getUTCDay();
}

export function getHabitAnchorWindow(
  anchor: DynamicHabitAnchor,
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  profile?: LifeProfile,
  sunSessions?: HabitSunSessions,
  durationMin = 15
): { start: number; end: number; ideal: number; preferEnd: boolean } | null {
  if (anchor === 'any-free-slot') return null;

  const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes ?? plan.sunriseMin;
  const dhuhr = prayers.find((p) => p.id === 'dhuhr')?.adhanMinutes ?? 12 * 60;
  const asr = prayers.find((p) => p.id === 'asr')?.adhanMinutes ?? 15 * 60 + 15;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? plan.maghribMin;
  const isha = prayers.find((p) => p.id === 'isha')?.adhanMinutes ?? 19 * 60 + 30;
  const preBuffer = prayerPreBuffer(profile);
  const friday = plan.weekday === FRIDAY_WEEKDAY;
  const endOf = (id: PrayerTimeItem['id'], adhanMinutes: number, next?: number) =>
    resolvePrayerWindow({ id, adhanMinutes }, profile, friday, next).endMin;
  const fajrEnd = endOf('fajr', fajr, dhuhr);
  const dhuhrEnd = endOf('dhuhr', dhuhr, asr);
  const asrEnd = endOf('asr', asr, maghrib);
  const maghribEnd = endOf('maghrib', maghrib, isha);
  const ishaEnd = endOf('isha', isha);
  const postBuffer = dhuhrEnd - dhuhr;
  const bedtime = plan.bedtimeMin > plan.wakeMin ? plan.bedtimeMin : 1440;

  if (isSunAnchor(anchor) || isSunEndAnchor(anchor)) {
    return getSunAnchorWindow(anchor, { sunrise, dhuhr, asr, maghrib, preBuffer, postBuffer, dhuhrEnd, asrEnd, sun: sunSessions });
  }

  switch (anchor) {
    case 'after-wake': {
      const start = pushPastDawnBlocks(dayDawnMin(plan), durationMin, prayers, plan, profile);
      return { start, end: start + 90, ideal: start, preferEnd: false };
    }
    case 'before-sleep':
      return {
        start: Math.max(plan.wakeMin, bedtime - 60),
        end: bedtime - 5,
        ideal: bedtime - 5,
        preferEnd: true,
      };
    case 'after-fajr':
      return { start: fajrEnd, end: sunrise, ideal: fajrEnd, preferEnd: false };
    case 'sunrise-light':
      return {
        start: sunrise + 15,
        end: Math.min(dhuhr - preBuffer, sunrise + 75),
        ideal: sunrise + 15,
        preferEnd: false,
      };
    case 'duha':
      return {
        start: sunrise + 30,
        end: dhuhr - preBuffer,
        ideal: Math.min(dhuhr - 45, sunrise + 75),
        preferEnd: false,
      };
    case 'after-dhuhr':
      return {
        start: dhuhrEnd,
        end: asr - preBuffer,
        ideal: dhuhrEnd,
        preferEnd: false,
      };
    case 'after-asr':
      return {
        start: asrEnd,
        end: maghrib - preBuffer,
        ideal: asrEnd,
        preferEnd: false,
      };
    case 'pre-maghrib':
      return {
        start: Math.max(asrEnd, maghrib - 75),
        end: maghrib - preBuffer,
        ideal: maghrib - preBuffer,
        preferEnd: true,
      };
    case 'after-maghrib':
      return {
        start: maghribEnd,
        end: isha - preBuffer,
        ideal: maghribEnd,
        preferEnd: false,
      };
    case 'after-isha':
      return {
        start: ishaEnd,
        end: bedtime,
        ideal: ishaEnd,
        preferEnd: false,
      };
  }
}

/** Start minute of a habit of `durationMin` in its anchor window; end-hugging anchors start `durationMin` before the end. */
export const anchorWindowStart = (win: { start: number; end: number; ideal: number; preferEnd: boolean }, durationMin: number): number =>
  win.preferEnd ? Math.max(win.start, win.end - durationMin) : win.ideal;

/**
 * Dynamically places `'active'` habits for today into genuine non-overlapping slots
 * inside `computeFreeWindows` according to each habit's prayer/sun anchor, falling back
 * to the nearest available free window (or marking flexible if none fits).
 * `'planned'` habits are strictly excluded until activated.
 */
