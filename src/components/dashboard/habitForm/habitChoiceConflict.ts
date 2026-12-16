import type {
  DailyRhythmPlan, DynamicHabitAnchor, HabitMagnet, HabitMagnetPeriod, HabitSunSessions,
  LifeProfile, PrayerTimeItem, ScheduleBlock,
} from '../../../types/dayrhythm';
import { anchorWindowStart, getHabitAnchorWindow } from '../../../engines/rhythm/habitAnchors';
import { magnetLabelAr, type HabitMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { checkSmartScheduleConflict, type SmartScheduleConflictResult } from '../../../engines/rhythm/smartConflicts';
import { keepRange } from '../../../engines/rhythm/magnetRange';
import { buildLockedIntervalsAndBlocks, findLockedCollision } from '../../../engines/rhythm/timelineIntervals';
import { weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { to24 } from './radialDialMath';

export interface HabitChoice {
  magnet: HabitMagnet | null;
  /** Today's slot of `magnet`; ignored without a magnet. */
  magnetSlot: HabitMagnetSlot | undefined;
  anchor: DynamicHabitAnchor;
  fixedTime24: string;
  durationMin: number;
  /** A point in time: only a blocked link is reported. */
  reminderOnly?: boolean;
  todayIso: string;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  sunSessions?: HabitSunSessions;
  occupiedBlocks: ScheduleBlock[];
}

const NONE: SmartScheduleConflictResult = { hasConflict: false, warnings: [], suggestedTime24: null, suggestedTime12Ar: null };

/** The one conflict check of the habit form: it looks only at what the user has selected. */
export function checkHabitChoiceConflict(c: HabitChoice): SmartScheduleConflictResult {
  const linked = c.magnet ? c.magnetSlot : undefined;
  // A blocked link means "not placed": no suggestion, since moving it would silently unlink it.
  if (linked?.blocked) return { ...NONE, hasConflict: true, warnings: [linked.blocked.reasonAr] };
  if (c.reminderOnly) return NONE;
  // A range's length is today's gap between its anchors, not the form's duration.
  const durationMin = linked && c.magnet?.untilPeriod ? linked.endMin - linked.startMin : c.durationMin;
  // The shared check pads short items to 10 min, which would flag a 5-min habit flush against a prayer.
  if (linked && durationMin < 10) return NONE;

  let time24 = '';
  if (linked) time24 = to24(linked.startMin);
  else if (!c.magnet && c.fixedTime24) time24 = c.fixedTime24;
  else if (!c.magnet && c.anchor !== 'any-free-slot') {
    const win = getHabitAnchorWindow(c.anchor, c.prayers, c.plan, c.profile, c.sunSessions, c.durationMin);
    if (win) time24 = to24(Math.round(anchorWindowStart(win, c.durationMin)) % 1440);
  }
  if (!time24) return NONE;

  const result = checkSmartScheduleConflict({
    time24,
    durationMinutes: Math.max(0, Math.min(480, Math.round(durationMin))),
    dateIso: c.todayIso,
    prayers: c.prayers,
    plan: c.plan,
    profile: c.profile,
    occupiedBlocks: c.occupiedBlocks,
  });
  // Post-Fajr rest is walled on the timeline but unknown to the shared check.
  const [, hh, mm] = time24.match(/^(\d{1,2}):(\d{2})$/) ?? [];
  if (hh === undefined) return result;
  const at = Number(hh) * 60 + Number(mm);
  const walls = buildLockedIntervalsAndBlocks(c.prayers, c.plan, c.profile, weekdayOfIso(c.todayIso) ?? c.plan.weekday)
    .collisionIntervals.filter((i) => i.postFajrRest);
  const rest = findLockedCollision(at, at + Math.max(10, durationMin), walls);
  return rest ? { ...result, hasConflict: true, warnings: [...result.warnings, rest.reasonAr] } : result;
}

/** Text of the warning slot; a linked choice is named so the reason is never ambiguous. */
export function conflictMessageAr(
  conflict: Pick<SmartScheduleConflictResult, 'hasConflict' | 'warnings'>,
  magnet: HabitMagnet | null,
  isFriday = false
): string | null {
  if (!conflict.hasConflict) return null;
  const reason = conflict.warnings[0] ?? 'تعارض';
  return magnet ? `«${magnetLabelAr(magnet, isFriday)}»: ${reason}` : reason;
}

/** The magnet after a قبل / بعد tap: the gap survives only when the side stays the same. */
export function edgeChoice(current: HabitMagnet | null, period: HabitMagnetPeriod, edge: HabitMagnet['edge']): HabitMagnet {
  const same = current?.period === period && current.edge === edge ? current : null;
  return { period, edge, ...(same?.offsetMin ? { offsetMin: same.offsetMin } : {}), ...(same ? keepRange(same, edge) : {}) };
}
