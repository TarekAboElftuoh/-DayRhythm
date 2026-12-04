import type React from 'react';
import type {
  ActiveSanctuaryState,
  DailyRhythmPlan,
  DynamicHabit,
  GoogleTaskItem,
  HabitSunSessions,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  QuietModeType,
  ResolvedHabitPlacement,
  ScheduleBlock,
  TaskSoundCategory,
  TravelState,
} from '../../types/dayrhythm';
import type { PrayerTimeEntry } from '../buildExactAlarms';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import type { TimedDayTask } from '../../engines/rhythm/dayTaskTimeline';

export interface UseRemindersEffectParams {
  activeTimeZone: string;
  nowTickMin: number;
  waterRemindersEnabled: boolean;
  dailyRhythmPlan: DailyRhythmPlan;
  hydrationToday: HydrationDayLog | undefined;
  travelState: TravelState;
  lowEnergyActive: boolean;
  prayers: PrayerTimeEntry[];
  medications: MedicationItem[];
  liveBlocks: ScheduleBlock[];
  googleTasks: GoogleTaskItem[];
  dayTasks?: TimedDayTask[];
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
  lifeProfile?: LifeProfile;
  sunlightSessions?: HabitSunSessions;
  /** Full computed sessions + master switch: an active Red Sun window replaces the standalone solar alerts. */
  sunWindowSessions?: ComputedSunlightSession[];
  sunlightEnabled?: boolean;
  includePrayerAnchors: boolean;
  adhanOverrideSilent?: boolean;
  adhanLeadMinutes?: number;
  activeSanctuary: ActiveSanctuaryState;
  quietMode: QuietModeType;
  firedReminderKeysRef: React.MutableRefObject<Set<string>>;
  acknowledgedBlockIdsRef: React.MutableRefObject<Set<string>>;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, opts?: Record<string, unknown>) => boolean | void;
  handleLogWaterCup: (opts?: { fromRemote?: boolean; waterOpId?: string; dateKey?: string }) => void;
  handleAcknowledgeAudioAlert: () => void;
}

export interface ReminderCheckCtx {
  todayIso: string;
  todayW: number;
  canFireScheduled: (occurrenceKey: string, triggerMin: number, maxLagMin: number) => boolean;
}
