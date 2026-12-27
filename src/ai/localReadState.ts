import type {
  DailyRhythmPlan, DynamicHabit, GeoLocation, GoogleCalendarEventItem, DayTask, HydrationDayLog,
  MedicationItem, PrayerTimeItem, ResolvedHabitPlacement, ScheduleBlock, SunlightSettings, WeatherHydrationInfo,
} from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import type { AiRuntimeState } from '../types/rhythm/aiActions';
import type { GoogleLinkState } from '../services/googleOfflineAccess';
import { formatMinutes24h, getNowMinutesInTimeZone } from '../engines/prayerEngine';

export interface GeminiDayState {
  dateIso: string;
  location: GeoLocation;
  timeZone: string;
  plan: DailyRhythmPlan;
  prayers: PrayerTimeItem[];
  sunSessions: ComputedSunlightSession[];
  sunlightSettings: SunlightSettings;
  blocks: ScheduleBlock[];
  hydrationHistory: HydrationDayLog[];
  weather: WeatherHydrationInfo | null;
  sync: { status: GoogleLinkState; lastSyncedAt: string | null; pendingQueueCount: number };
  runtime?: AiRuntimeState;
}

/** Local input to the read tools. Only the selected tool result is sent to Gemini. */
export interface GeminiLocalReadState {
  day?: GeminiDayState;
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTask[];
  medications: MedicationItem[];
  habits: DynamicHabit[];
  resolvedHabits: ResolvedHabitPlacement[];
}

export function currentWater(day: GeminiDayState, now: Date) {
  const log = day.hydrationHistory.find((item) => item.dateKey === day.dateIso);
  const cupsDrunk = log?.cupsLogged ?? 0;
  const targetCups = log?.targetCups ?? day.plan.activeTargetCups;
  const nowMin = getNowMinutesInTimeZone(day.timeZone, now);
  const next = cupsDrunk < targetCups
    ? day.plan.hydrationSlots.find((slot) => slot.timeMinutes >= nowMin && !log?.slots[slot.cupIndex - 1])
    : undefined;
  return { cupsDrunk, targetCups, nextCup: next ? formatMinutes24h(next.timeMinutes) : null };
}
