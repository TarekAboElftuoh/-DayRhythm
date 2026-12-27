import type {
  DailyRhythmPlan, DynamicHabit, DynamicHabitAnchor, HabitMagnet, HabitMagnetPeriod, HabitSunSessions,
  LifeProfile, PrayerTimeItem, ScheduleBlock,
} from '../../../types/dayrhythm';
import { formatMinutes12h, formatTime24To12h } from '../../../engines/prayerEngine';
import type { MagnetDayContext } from '../../../engines/rhythm/anchorMatrix';
import { DYNAMIC_HABIT_ANCHOR_LABELS, getHabitAnchorWindow, resolveWeekdayFromIso } from '../../../engines/rhythm/habitAnchors';
import { clampHabitDuration } from '../../../engines/rhythm/habitLimits';
import { magnetLabelAr, previewFixedSlot, type HabitMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { keepRange } from '../../../engines/rhythm/magnetRange';
import type { SmartScheduleConflictResult } from '../../../engines/rhythm/smartConflicts';
import { anchorRoom, dialWalls, nearestFreeStart, resolveOtherHabitSlots } from './dialWalls';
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
  habits?: ReadonlyArray<DynamicHabit>;
  editingHabitId?: string | null;
  suhoorPolicy?: DynamicHabit['suhoorPolicy'];
  lockMerge?: boolean;
}

export interface HabitChoiceConflictResult extends SmartScheduleConflictResult {
  /** Soft muted overlap note (e.g. calendar event under a fixed-time habit, D2) — never amber. */
  softNoteAr?: string | null;
  /** When the conflict happens: the habit's minutes inside the blocking wall, e.g. "11:40 ص – 11:45 ص". */
  overlapAr?: string | null;
  /** The overlap lies wholly in the protected minutes before an Adhan. */
  beforeAdhan?: boolean;
}

const NONE: HabitChoiceConflictResult = { hasConflict: false, warnings: [], suggestedTime24: null, suggestedTime12Ar: null };

function softEventNoteAr(startMin: number, endMin: number, blocks: ReadonlyArray<ScheduleBlock>): string | null {
  for (const blk of blocks) {
    if (blk.deleted || blk.isAllDay || blk.isAnchor || blk.source === 'creative') continue;
    const bStart = blk.startMin;
    const bEnd = blk.startMin + Math.max(1, blk.durationMin);
    if (startMin < bEnd && endMin > bStart) {
      const label = (blk.categoryAr || blk.emojiPair || 'موعد آخر').trim().slice(0, 42);
      return `يتزامن مع «${label}» (${formatMinutes12h(bStart)} – ${formatMinutes12h(bEnd)})`;
    }
  }
  return null;
}

type Blocked = NonNullable<HabitMagnetSlot['blocked']>;

/** The habit's minutes inside the wall that blocks it, as the warning's "when"; none for a dayless reason. */
export function blockedOverlap(
  slot: Pick<HabitMagnetSlot, 'startMin' | 'endMin'>, blocked: Blocked, prayers: ReadonlyArray<PrayerTimeItem>,
): Pick<HabitChoiceConflictResult, 'overlapAr' | 'beforeAdhan'> {
  const from = Math.max(slot.startMin, blocked.startMin);
  const to = Math.min(slot.endMin, blocked.endMin);
  if (to <= from) return { overlapAr: null, beforeAdhan: false };
  const day = (m: number) => ((m % 1440) + 1440) % 1440;
  const raw = blocked.kind === 'prayer' ? prayers.find((p) => p.nameAr === blocked.labelAr)?.adhanMinutes : undefined;
  // Same folded axis as the wall: tonight's post-midnight Isha guard piece ends at 24:00, its Adhan is 00:xx.
  const adhan = raw !== undefined && raw < blocked.startMin ? raw + 1440 : raw;
  return {
    overlapAr: `${formatMinutes12h(day(from), 'ar')} – ${formatMinutes12h(day(to), 'ar')}`,
    beforeAdhan: adhan !== undefined && to <= adhan && from >= blocked.startMin,
  };
}

/** Single unified verdict shared with the timeline placer: free on the form == placeable. */
export function checkHabitChoiceConflict(c: HabitChoice): HabitChoiceConflictResult {
  const linked = c.magnet ? c.magnetSlot : undefined;
  // A blocked link means "not placed": no suggestion, since moving it would silently unlink it.
  if (linked?.blocked) {
    return { ...NONE, hasConflict: true, warnings: [linked.blocked.reasonAr], ...blockedOverlap(linked, linked.blocked, c.prayers) };
  }
  if (c.reminderOnly || linked) return NONE;

  const durationMin = clampHabitDuration(c.durationMin);
  const weekday = resolveWeekdayFromIso(c.todayIso) ?? c.plan.weekday;
  const ctx: MagnetDayContext = {
    todayIso: c.todayIso, weekday, prayers: c.prayers, plan: c.plan, profile: c.profile, sunSessions: c.sunSessions,
  };
  const habits = c.habits ?? [];

  if (!c.magnet && c.fixedTime24) {
    const slot = previewFixedSlot(
      c.editingHabitId ?? null, c.fixedTime24, c.anchor, durationMin, habits, ctx, c.suhoorPolicy, c.reminderOnly, c.lockMerge
    );
    if (!slot) return NONE;
    // D3: Suhoor is decided by SuhoorAsk at save, never an amber live conflict.
    if (slot.blocked && slot.blocked.kind !== 'suhoor') {
      const others = resolveOtherHabitSlots(habits, c.editingHabitId, ctx);
      const walls = dialWalls(ctx, { suhoorPolicy: c.suhoorPolicy, reminderOnly: c.reminderOnly, sleepLink: false }, others);
      const sug = nearestFreeStart(walls, slot.startMin, durationMin);
      const suggestedTime24 = sug === null ? null : to24(sug);
      return {
        hasConflict: true,
        warnings: [slot.blocked.reasonAr],
        suggestedTime24,
        suggestedTime12Ar: suggestedTime24 ? formatTime24To12h(suggestedTime24, 'ar') : null,
        ...blockedOverlap(slot, slot.blocked, c.prayers),
      };
    }
    const softNoteAr = softEventNoteAr(slot.startMin, slot.endMin, c.occupiedBlocks);
    return softNoteAr ? { ...NONE, softNoteAr } : NONE;
  }

  if (!c.magnet && c.anchor !== 'any-free-slot') {
    const win = getHabitAnchorWindow(c.anchor, c.prayers, c.plan, c.profile, c.sunSessions, durationMin);
    if (!win) return NONE;
    const others = resolveOtherHabitSlots(habits, c.editingHabitId, ctx);
    const walls = dialWalls(ctx, { suhoorPolicy: c.suhoorPolicy, reminderOnly: c.reminderOnly, sleepLink: false }, others);
    if (!anchorRoom(walls, win, durationMin)) {
      const label = DYNAMIC_HABIT_ANCHOR_LABELS[c.anchor]?.labelAr ?? c.anchor;
      return { ...NONE, hasConflict: true, warnings: [`المرتكز «${label}» ممتلئ أو لا يتسع للمدة`] };
    }
  }

  return NONE;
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
