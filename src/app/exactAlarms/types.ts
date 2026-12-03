import type {
  DailyRhythmPlan,
  DynamicHabit,
  GoogleTaskItem,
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

export type PrayerTimeEntry = ReturnType<typeof calculateEgyptianPrayerTimes>[number];

export interface ExactAlarmEntry {
  id: string;
  kind: 'prayer' | 'water' | 'medication' | 'event' | 'task' | 'habit';
  title: string;
  body: string;
  triggerAtMs: number;
  snoozeMinutes: number;
  medicationId?: string;
  doseTime24?: string;
  /** Fused sun-habit alert only: drives the native diagonal two-triangle card + "تم" habit completion. */
  habitId?: string;
  secondaryEmoji?: string;
  primaryColorHex?: string;
  secondaryColorHex?: string;
  fusedDescriptionAr?: string;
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
  googleTasks: GoogleTaskItem[];
  /** Timed DayTasks for today (selectTimedDayTasksToday). */
  dayTasks?: TimedDayTask[];
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
  /** Omitted → nothing is scheduled past today's own alarms. */
  tomorrow?: TomorrowAlarmDay;
}

export interface AlarmBuildCtx {
  nowMs: number;
  todayW: number;
  snoozeMinutes: number;
  msForMinuteToday: (targetMin: number) => number;
  isSilencedAt: (minOfDay: number, triggerAtMs: number) => boolean;
}
