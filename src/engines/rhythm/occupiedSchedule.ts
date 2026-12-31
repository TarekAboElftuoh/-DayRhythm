import type {
  DailyRhythmPlan,
  DynamicHabit,
  GeoLocation,
  LifeProfile,
  PrayerTimeItem,
  ScheduleBlock,
  TravelState,
} from '../../types/dayrhythm';
import { getTimeZoneUtcOffsetHours } from '../prayerEngine';
import { resolveLocationOn } from '../schedule/travelPause';
import { canOverlap } from './habitOverlap';
import { checkSmartScheduleConflict, type SmartScheduleConflictResult } from './smartConflicts';
import {
  isSystemBlockId,
  type DayTimelineLockedBlock,
  type DayTimelineModel,
  type DayTimelinePlacedItem,
} from './timelineTypes';
import { buildTomorrowTimeline, type BuildTomorrowTimelineInput } from './tomorrowTimeline';

const BG_TITLE_RE = /(كوب\s*(ماء|الاستيقاظ)|شرب\s*(ال)?ماء|تذكير\s*المياه|ترطيب|hydration|water\s*cup|wake\s*cup|دواء|جرعة|فيتامين|مكمل|علاج|medication|vitamin|supplement|أشعة\s*الشمس|جلسة\s*شمس|شروق|الشروق|sunrise|sunlight|\buv\b|تذكير\s*النظام|system\s*reminder)/i;

export function isBackgroundPlacedItem(item: DayTimelinePlacedItem): boolean {
  // A habit stays editable whatever its title says.
  if (item.dayTaskId || item.kind === 'habit') return false;
  const sid = item.sourceId || item.scheduleBlockId || '';
  if (isSystemBlockId(sid)) return true;
  if (item.emoji === '💧' || item.emoji === '🥤' || item.emoji === '💊') return true;
  // A calendar event is the user's own wording: only the emoji the app puts on its reminders counts.
  if (item.googleEventId) return /^\s*(💧|🥤|💊)/u.test(item.title || '');
  return BG_TITLE_RE.test(item.title || '');
}

/** Resolves the effective location on a given date (honoring active travel pauses). */
export function resolveProfileLocationOn(
  travelState: TravelState | undefined,
  profile: LifeProfile,
  dateIso: string
): GeoLocation {
  return resolveLocationOn(
    travelState,
    {
      id: 'profile_loc',
      nameAr: profile.currentCityName,
      nameEn: profile.currentCityName,
      lat: profile.currentLat,
      lng: profile.currentLng,
      tzOffsetHours: getTimeZoneUtcOffsetHours(profile.currentTimeZone),
      timeZone: profile.currentTimeZone,
    },
    dateIso
  );
}

/**
 * Single occupied-interval builder shared across TomorrowTimeline, BlockEditorSheet, and CreateEventModal.
 * Completed blocks remain occupied so new or edited items never collide with already-finished slots.
 */
export function buildOccupiedScheduleBlocks(
  placed: ReadonlyArray<DayTimelinePlacedItem>,
  options?: {
    excludeId?: string;
    allowOverlap?: boolean;
    liveHabit?: DynamicHabit;
  }
): ScheduleBlock[] {
  if (options?.allowOverlap) return [];
  const excludeId = options?.excludeId ?? '';
  const liveHabit = options?.liveHabit;
  return placed
    .filter((p) => {
      if (p.id === excludeId || isBackgroundPlacedItem(p) || p.habit?.reminderOnly) return false;
      if (liveHabit && p.habit && canOverlap(liveHabit, p.habit)) return false;
      return true;
    })
    .map((p) => ({
      id: p.id,
      title: p.title,
      emoji: p.emoji,
      emojiPair: p.emoji,
      categoryAr: p.kind,
      startMin: p.startMin,
      durationMin: p.durationMin,
      minDurationMin: 5,
      isAnchor: false,
      isBreak: false,
      fixed: false,
      priority: 1,
      completed: p.completed,
      source: 'offline',
      travelGroup: 'A_FIXED',
      canShiftEvening: true,
      deleted: false,
    }));
}

/** Tomorrow's visual model hides finished cards while keeping the full model intact for collision checks. */
export function buildVisibleTomorrowModel(fullModel: DayTimelineModel): DayTimelineModel {
  return {
    ...fullModel,
    placedBlocks: fullModel.placedBlocks.filter((p) => !p.completed),
  };
}

export interface TargetDaySchedule {
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  placedBlocks: DayTimelinePlacedItem[];
  lockedBlocks: DayTimelineLockedBlock[];
}

export interface ResolveTargetDayScheduleParams {
  targetDateIso: string;
  todayIso: string;
  today: TargetDaySchedule;
  future?: Omit<BuildTomorrowTimelineInput, 'tomorrowIso' | 'location'>;
}

/** Resolves prayers, plan, full placed blocks (including completed), and locked anchors for any target date. */
export function resolveTargetDaySchedule(params: ResolveTargetDayScheduleParams): TargetDaySchedule {
  if (!params.targetDateIso || params.targetDateIso === params.todayIso || !params.future) {
    return params.today;
  }
  const location = resolveProfileLocationOn(params.future.travelState, params.future.profile, params.targetDateIso);
  const built = buildTomorrowTimeline({
    ...params.future,
    tomorrowIso: params.targetDateIso,
    location,
    // The day after a trip is lived on the home clock.
    timeZone: location.timeZone || params.future.timeZone,
  });
  return {
    prayers: built.prayers,
    plan: built.plan,
    placedBlocks: built.model.placedBlocks,
    lockedBlocks: built.model.lockedBlocks,
  };
}

export function evaluateEventSlotConflict(params: ResolveTargetDayScheduleParams & {
  time24: string;
  durationMinutes: number;
  allowOverlap: boolean;
  profile: LifeProfile;
}): {
  conflict: SmartScheduleConflictResult;
  occupiedBlocks: ScheduleBlock[];
  lockedBlocks: DayTimelineLockedBlock[];
} {
  const day = resolveTargetDaySchedule(params);
  const occupiedBlocks = buildOccupiedScheduleBlocks(day.placedBlocks, { allowOverlap: params.allowOverlap });
  const conflict = checkSmartScheduleConflict({
    time24: params.time24,
    durationMinutes: Math.max(0, Math.min(1440, Math.round(params.durationMinutes))),
    dateIso: params.targetDateIso,
    prayers: day.prayers,
    plan: day.plan,
    profile: params.profile,
    occupiedBlocks,
  });
  return { conflict, occupiedBlocks, lockedBlocks: day.lockedBlocks };
}
