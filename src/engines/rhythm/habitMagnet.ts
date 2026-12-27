import type { DynamicHabit, DynamicHabitAnchor, HabitMagnet, HabitMagnetPeriod } from '../../types/dayrhythm';
import type { MagnetDayContext } from './anchorMatrix';
import { clamp } from './constants';
import { DRAFT_HABIT_ID, resolvePinnedSlots, type PinnedSlot, type ResolvePinnedInput } from './habitPriority';
import { SUN_WINDOW_NAME_AR } from './sunAnchors';

export { resolveMagnetEdge, type MagnetDayContext } from './anchorMatrix';

export type HabitMagnetSlot = Pick<PinnedSlot, 'startMin' | 'endMin' | 'blocked' | 'afterNapAr'>;
export type HabitMagnetSlots = ReadonlyMap<string, HabitMagnetSlot>;
export type ResolveMagnetSlotsInput = ResolvePinnedInput;

/**
 * The linked habits' share of resolvePinnedSlots. Habits on the same period and edge stack away from it.
 * Completed habits keep their place so the rest of the stack never jumps. A blocked habit is never moved.
 */
export function resolveMagnetSlots(input: ResolveMagnetSlotsInput): HabitMagnetSlots {
  return new Map([...resolvePinnedSlots(input)].filter(([, slot]) => slot.tier === 'linked'));
}

/** Form preview: where a draft magnet habit would land today, stacked among the saved habits. */
export function previewMagnetSlot(
  editingId: string | null,
  magnet: HabitMagnet,
  durationMin: number,
  habits: ReadonlyArray<DynamicHabit>,
  ctx: MagnetDayContext,
  suhoorPolicy?: DynamicHabit['suhoorPolicy'],
  reminderOnly?: boolean,
  lockMerge?: boolean
): HabitMagnetSlot | undefined {
  const id = editingId ?? DRAFT_HABIT_ID;
  // Always due, so a weekly or planned habit still shows its time.
  const draft: DynamicHabit = { id, title: '', status: 'active', anchor: 'any-free-slot', durationMin, completedDates: [], magnet, suhoorPolicy,
    reminderOnly, lockMerge };
  const list = habits.some((h) => h.id === id) ? habits.map((h) => (h.id === id ? draft : h)) : [...habits, draft];
  const previewCtx = ctx.profile?.habitPause ? { ...ctx, profile: { ...ctx.profile, habitPause: null } } : ctx;
  return resolveMagnetSlots({ ...previewCtx, habits: list }).get(id);
}

/** Form preview: where a fixed-time draft habit would land today, using the placer's exact walls and habit order. */
export function previewFixedSlot(
  editingId: string | null,
  time24: string,
  anchor: DynamicHabitAnchor,
  durationMin: number,
  habits: ReadonlyArray<DynamicHabit>,
  ctx: MagnetDayContext,
  suhoorPolicy?: DynamicHabit['suhoorPolicy'],
  reminderOnly?: boolean,
  lockMerge?: boolean
): PinnedSlot | undefined {
  const id = editingId ?? DRAFT_HABIT_ID;
  const draft: DynamicHabit = {
    id, title: '', status: 'active', anchor, fixedTime24: time24, durationMin,
    completedDates: [], magnet: undefined, suhoorPolicy, reminderOnly, lockMerge,
  };
  const list = habits.some((h) => h.id === id) ? habits.map((h) => (h.id === id ? draft : h)) : [...habits, draft];
  const previewCtx = ctx.profile?.habitPause ? { ...ctx, profile: { ...ctx.profile, habitPause: null } } : ctx;
  return resolvePinnedSlots({ ...previewCtx, habits: list }).get(id);
}

const PERIOD_LABELS_AR: Record<HabitMagnetPeriod, string> = {
  fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء',
  ...SUN_WINDOW_NAME_AR,
  wake: 'الاستيقاظ', sleep: 'النوم',
};

export const magnetPeriodLabelAr = (period: HabitMagnetPeriod, isFriday = false): string =>
  period === 'dhuhr' && isFriday ? 'الجمعة' : PERIOD_LABELS_AR[period];

export const magnetLabelAr = (magnet: HabitMagnet, isFriday = false): string =>
  magnet.untilPeriod && magnet.edge === 'after'
    ? `بين ${magnetPeriodLabelAr(magnet.period, isFriday)} و${magnetPeriodLabelAr(magnet.untilPeriod, isFriday)}`
    : `${magnet.edge === 'before' ? 'قبل' : 'بعد'} ${magnetPeriodLabelAr(magnet.period, isFriday)}`;

const BACKUP_ANCHORS: Record<HabitMagnetPeriod, Record<HabitMagnet['edge'], DynamicHabitAnchor>> = {
  fajr: { before: 'after-wake', after: 'after-fajr' },
  dhuhr: { before: 'duha', after: 'after-dhuhr' },
  asr: { before: 'after-dhuhr', after: 'after-asr' },
  maghrib: { before: 'pre-maghrib', after: 'after-maghrib' },
  isha: { before: 'after-maghrib', after: 'after-isha' },
  'sun-morning': { before: 'after-fajr', after: 'sun-morning-end' },
  'sun-noon': { before: 'duha', after: 'sun-noon-end' },
  'sun-evening': { before: 'after-asr', after: 'sun-evening-end' },
  wake: { before: 'after-wake', after: 'after-wake' },
  sleep: { before: 'before-sleep', after: 'before-sleep' },
};

/** Anchor saved beside a magnet, so app versions without magnets still place the habit sensibly. */
export const magnetBackupAnchor = (magnet: HabitMagnet): DynamicHabitAnchor => BACKUP_ANCHORS[magnet.period][magnet.edge];

/** Fixed time kept when the user detaches: on the 5-minute grid, rounded away from the period. */
export function detachTime24(magnet: HabitMagnet, startMin: number): string {
  const snapped = (magnet.edge === 'before' ? Math.floor : Math.ceil)(startMin / 5) * 5;
  const m = clamp(snapped, 0, 1435);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
