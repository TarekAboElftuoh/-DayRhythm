import type {
  DailyRhythmPlan,
  DynamicHabit,
  HabitSunSessions,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  QuietModeType,
  ResolvedHabitPlacement,
  ScheduleBlock,
  SunlightSettings,
  TravelState,
} from '../../types/dayrhythm';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import type { calculateEgyptianPrayerTimes } from '../../engines/prayerEngine';
import type { TimedDayTask } from '../../engines/rhythm/dayTaskTimeline';
import type { NativeMedicationSafetyFields } from '../../services/nativeBridgeTypes';

export type PrayerTimeEntry = ReturnType<typeof calculateEgyptianPrayerTimes>[number];

export interface ExactAlarmEntry extends NativeMedicationSafetyFields {
  id: string;
  /** 'calendar' = wake-up and Suhoor: an event to Android, with a ring count of its own. */
  kind: 'prayer' | 'water' | 'medication' | 'event' | 'calendar' | 'task' | 'habit';
  title: string;
  body: string;
  triggerAtMs: number;
  snoozeMinutes: number;
  medicationId?: string;
  doseTime24?: string;
  /** Every habit alarm carries it, so native "تم" marks that habit done. */
  habitId?: string;
  soundFamily?: string;
  /** Vibrate-only quiet mode: the native receiver shows the alert without sound. */
  muted?: boolean;
  /** Set when the alarm falls inside meeting full mute; travels with cloud-synced batches. */
  meetingUntilMs?: number;
  /** Shared phone/PC key (buildOccurrenceKey, same as the web checker). `id` stays the Android alarm id. */
  occurrenceKey?: string;
  /** Native category label for wake / Suhoor / sleep / nap / sun alarms. */
  sourceLabel?: string;
}

export interface TomorrowAlarmDay {
  iso: string;
  prayers: PrayerTimeEntry[];
  plan: DailyRhythmPlan;
  /** Zone of the day's prayers and wake-up: home again once a trip has ended. Omitted = the active zone. */
  timeZone?: string;
  /** After a trip: nothing of this day rings before the trip city's midnight. */
  notBeforeMs?: number;
  /** First day home: what is left of the evening before on the home clock, when home is behind the trip city. */
  homeEve?: { iso: string; prayers: PrayerTimeEntry[]; blocks: ScheduleBlock[] };
  /** Tomorrow only: its events, tasks and habits. */
  items?: AlarmDayItems;
}

export interface AlarmDayItems {
  blocks: ScheduleBlock[];
  dayTasks: TimedDayTask[];
  resolvedHabits: ResolvedHabitPlacement[];
  sunSessions?: HabitSunSessions;
}

export interface BuildExactAlarmsInput {
  activeTimeZone: string;
  todayCairoIso: string;
  lifeProfile: LifeProfile;
  dailyRhythmPlan: DailyRhythmPlan;
  quietMode: QuietModeType;
  quietUntilTs: number | null;
  adhanOverrideSilent: boolean;
  sanctuaryOverrideUntilMs: number;
  lowEnergyActive: boolean;
  includePrayerAnchors: boolean;
  prayers: PrayerTimeEntry[];
  sunlightSettings: SunlightSettings;
  sunlightSessions: ComputedSunlightSession[];
  waterRemindersEnabled: boolean;
  hydrationToday: HydrationDayLog | undefined;
  targetCups: number;
  travelState: TravelState;
  medications: MedicationItem[];
  liveBlocks: ScheduleBlock[];
  /** Timed DayTasks for today (selectTimedDayTasksToday). */
  dayTasks?: TimedDayTask[];
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
  /** Omitted → nothing is scheduled past today's own alarms. */
  tomorrow?: TomorrowAlarmDay;
  laterAlarmDays?: TomorrowAlarmDay[];
}

export interface AlarmBuildCtx {
  nowMs: number;
  todayW: number;
  snoozeMinutes: number;
  msForMinuteToday: (targetMin: number) => number;
  isSilencedAt: (minOfDay: number, triggerAtMs: number) => boolean;
}
