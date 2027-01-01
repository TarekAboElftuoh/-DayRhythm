import type { HabitSunSessions } from '../../types/dayrhythm';
import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, WeatherHydrationInfo,
} from '../../types/dayrhythm';

import type { PrayerAnchor } from '../../types/rhythm/waveOne';
import type { TaskUrgency } from './distributeOrder';
import type { TimedDayTask, UntimedDayTask } from './dayTaskTimeline';

export type ScientificEnergyCategory = 'deep_focus' | 'exercise' | 'light';

export function classifyScientificTaskEnergy(title: string): ScientificEnergyCategory {
  const normalized = (title || '').trim();
  if (
    /(\bdevops\b|\bcode\b|\bcoding\b|\bfocus\b|\bdeep\b|\bstudy\b|برمجة|كود|تطوير|مذاكرة|مراجعة|مشروع|عمل عميق|تركيز|تحليل|كتابة|تصميم|سيرفر|خادم)/i.test(
      normalized
    )
  ) {
    return 'deep_focus';
  }
  if (
    /(\bgym\b|\bworkout\b|\bexercise\b|\brun\b|\bwalk\b|جيم|تمرين|رياضة|مشي|جري|تمدد|كارديو)/i.test(
      normalized
    )
  ) {
    return 'exercise';
  }
  return 'light';
}

export type DayTimelineLockedKind =
  | 'prayer'
  | 'suhoor'
  | 'sleep'
  | 'nap'
  | 'post_fajr_sleep'
  | 'system';

export interface DayTimelineLockedBlock {
  id: string;
  kind: DayTimelineLockedKind;
  titleAr: string;
  emoji: string;
  startMin: number;
  endMin: number;
  durationMin: number;
  afterAdhanMin?: number; // prayer blocks only: configured minutes after the Adhan
  adhanMin?: number; // prayer blocks only: canonical Adhan minute (0..1439) for display
  prayerEndMin?: number; // prayer blocks only: canonical end minute (0..1439) for display
  isLocked: true;
  subtitleAr?: string;
  /** Medication rows only: one row per medication and minute, each dose toggled on its own. */
  med?: TimelineMedSlot;
}

export interface TimelineMedSlot {
  id: string;
  doses: Array<{ key: string; taken: boolean }>;
}

export interface DayTimelinePlacedItem {
  id: string;
  kind: 'habit' | 'task' | 'event';
  sourceId: string;
  title: string;
  emoji: string;
  startMin: number;
  endMin: number;
  durationMin: number;
  completed: boolean;
  energyCategory: ScientificEnergyCategory;
  subtitleAr?: string;
  googleEventId?: string;
  googleCalendarId?: string;
  googleHtmlLink?: string;
  habitId?: string;
  scheduleBlockId?: string;
  anchor?: DynamicHabitAnchor;
  isTodayOverride?: boolean;
  occurrenceIso?: string;
  habit?: DynamicHabit;
  scheduleBlock?: ScheduleBlock;
  /** Set for timed DayTasks (useDayTasks store id). */
  dayTaskId?: string;
  allowOverlap?: boolean;
  taskClash?: boolean;
  /** Live prayer link of a DayTask, so an undone move can put it back. */
  prayerAnchor?: PrayerAnchor;
  systemTask?: true;
}

export type DayTimelineConflictKind =
  | 'sleep'
  | 'prayer'
  | 'suhoor'
  | 'nap'
  | 'anchor_unavailable'
  | 'calendar'
  | 'habit';

export interface DayTimelineSuggestedSlot {
  startMin: number;
  endMin: number;
  time24: string;
  windowLabel: string;
  suggestedAnchor?: DynamicHabitAnchor;
  scientificNoteAr: string;
}

export interface DayTimelineUnplacedItem extends TaskUrgency {
  id: string;
  kind: 'habit' | 'task' | 'event';
  sourceId: string;
  title: string;
  emoji: string;
  durationMin: number;
  requestedStartMin: number | null;
  conflictKind: DayTimelineConflictKind;
  conflictReasonAr: string;
  suggestedSlot: DayTimelineSuggestedSlot | null;
  googleEventId?: string;
  googleCalendarId?: string;
  habit?: DynamicHabit;
  scheduleBlock?: ScheduleBlock;
  /** Set for untimed or collision-blocked DayTasks. */
  dayTaskId?: string;
}

export interface DayTimelineModel {
  wakeMin: number;
  bedtimeMin: number;
  windDownStartMin: number;
  lockedBlocks: DayTimelineLockedBlock[];
  placedBlocks: DayTimelinePlacedItem[];
  unplacedBlocks: DayTimelineUnplacedItem[];
  freeWindows: FreeWindow[];
  /** Prayer, sleep, nap and Suhoor ranges no habit may enter (grid drag walls). */
  hardIntervals?: LockedInterval[];
}

export interface BuildDayTimelineInput {
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  habits?: DynamicHabit[];
  /** Computed sun sessions for sun-* habit anchors. */
  sunSessions?: HabitSunSessions;
  blocks?: ScheduleBlock[];
  /** Current minute of day (Cairo). Suggestions never land before this; omitted = from wake. */
  nowMin?: number;
  medications?: MedicationItem[];
  /** Timed DayTasks of the day. Each claims its span (≥5 min) before habits; a locked collision sends it to the tray. */
  dayTasks?: TimedDayTask[];
  /** Open DayTasks of the day with no active time (tray candidates). */
  untimedDayTasks?: UntimedDayTask[];
  calendarEvents?: GoogleCalendarEventItem[];
  todayIso: string;
  weekday?: number;
  timeZone?: string;
}

export interface LockedInterval {
  kind: DayTimelineConflictKind;
  startMin: number;
  endMin: number;
  reasonAr: string;
  /** Short name for UI whispers (prayer name). */
  labelAr?: string;
  postFajrRest?: boolean;
}

/** This morning's sleep slice (previous bed -> today's wake). Tonight's slice keeps 'locked_seasonal_sleep'. */
export const SLEEP_TAIL_BLOCK_ID = 'locked_sleep_tail';

/** Only these locked kinds are fixed anchors: they reserve timeline space and split free slots. */
const BLOCKING_ANCHOR_KINDS: ReadonlySet<DayTimelineLockedKind> = new Set<DayTimelineLockedKind>([
  'prayer',
  'sleep',
  'nap',
  'post_fajr_sleep',
  'suhoor',
]);

/** Prayers and sleep-family anchors. Every other locked item (kind 'system') is non-blocking. */
export function isBlockingAnchor(blk: Pick<DayTimelineLockedBlock, 'kind'>): boolean {
  return BLOCKING_ANCHOR_KINDS.has(blk.kind);
}

/** Id prefixes of system-origin schedule blocks (sunlight, hydration, meds...). Never blocking. */
const SYSTEM_BLOCK_ID_PREFIXES = ['sunlight_', 'sunrise_', 'water_', 'hydration_', 'med_', 'medication_', 'vitamin_', 'reminder_', 'system_'];

export function isSystemBlockId(id: string): boolean {
  return SYSTEM_BLOCK_ID_PREFIXES.some((p) => id.startsWith(p));
}

