/**
 * Pure prayer-relative anchor resolver for medications and tasks.
 * Uses canonical 1A0 `PrayerAnchor` / `PrayerAnchorRef` types.
 * HARD INVARIANT: reads `adhanMinutes` and `prayerDurations` only; never mutates inputs.
 */
import type { PrayerTimeItem } from '../../types/rhythm/core';
import type { PrayerAnchor, PrayerAnchorRef } from '../../types/rhythm/waveOne';
import { formatMinutes24h } from '../prayer/formatting';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import {
  PRAYER_DURATION_LABELS_AR,
  resolvePrayerWindows,
  type PrayerWindowProfile,
} from '../prayer/prayerWindows';
import { wrap1440 } from './constants';

export const PRAYER_ANCHOR_REFS: readonly PrayerAnchorRef[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYER_ANCHOR_OFFSETS = [0, 5, 10, 15, 20, 30, 45, 60] as const;
export const PRAYER_ANCHOR_MIN_OFFSET = 0;
export const PRAYER_ANCHOR_MAX_OFFSET = 120;
export const PRAYER_ANCHOR_STEP = 5;

const DAY_MIN = 1440;

export interface PrayerAnchorContext {
  readonly prayers: ReadonlyArray<Readonly<Pick<PrayerTimeItem, 'id' | 'adhanMinutes' | 'isObligatory'>>>;
  readonly profile?: Readonly<PrayerWindowProfile & Partial<{ adhanLeadMinutes: number }>>;
  readonly weekday?: number;
}

export interface ResolvePrayerAnchorOptions {
  /** Grid step in minutes (default 5; pass 1 for exact minute precision). */
  readonly stepMin?: number;
  /** 'clamp' (default) clamps into [0, 1440 - stepMin]; 'wrap' wraps modulo 1440. */
  readonly boundary?: 'clamp' | 'wrap';
}

export function isPrayerAnchorRef(ref: unknown): ref is PrayerAnchorRef {
  return ref === 'fajr' || ref === 'dhuhr' || ref === 'asr' || ref === 'maghrib' || ref === 'isha';
}

export function clampPrayerAnchorOffset(offsetMin: number): number {
  if (!Number.isFinite(offsetMin)) return 0;
  return Math.max(PRAYER_ANCHOR_MIN_OFFSET, Math.min(PRAYER_ANCHOR_MAX_OFFSET, Math.round(offsetMin)));
}

export function normalizePrayerAnchor(anchor: PrayerAnchor | null | undefined): PrayerAnchor | null {
  if (!anchor || !isPrayerAnchorRef(anchor.ref)) return null;
  if (anchor.edge !== 'before' && anchor.edge !== 'after') return null;
  if (!Number.isFinite(anchor.offsetMin)) return null;
  return { ref: anchor.ref, edge: anchor.edge, offsetMin: clampPrayerAnchorOffset(anchor.offsetMin) };
}

export function samePrayerAnchor(a: PrayerAnchor | null | undefined, b: PrayerAnchor | null | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.ref === b.ref && a.edge === b.edge && a.offsetMin === b.offsetMin;
}

const lastGridBefore = (min: number, step: number): number => (Math.ceil(min / step) - 1) * step;
const firstSafeOffset = (buffer: number, step: number): number => (Math.floor(buffer / step) + 1) * step;

function applyBoundary(min: number, step: number, boundary: 'clamp' | 'wrap'): number {
  if (boundary === 'wrap') return wrap1440(min);
  const maxGrid = DAY_MIN - step;
  return Math.max(0, Math.min(maxGrid, min));
}

/**
 * Resolves a prayer-relative anchor to effective minutes of the day.
 * - `before`: `adhanMinutes - offsetMin` (snapped to grid, keeping pre-buffer edge safe).
 * - `after`: `(adhanMinutes + prayerDuration) + offsetMin` (never landing inside the prayer window).
 * Returns null if the referenced prayer is missing or inputs are invalid.
 */
export function resolvePrayerAnchorMinutes(
  anchor: PrayerAnchor,
  ctx: PrayerAnchorContext,
  options?: ResolvePrayerAnchorOptions,
): number | null {
  if (!isPrayerAnchorRef(anchor.ref)) return null;
  if (anchor.edge !== 'before' && anchor.edge !== 'after') return null;
  if (!Number.isFinite(anchor.offsetMin)) return null;

  const step = Math.max(1, Math.round(options?.stepMin ?? PRAYER_ANCHOR_STEP));
  const boundary = options?.boundary ?? 'clamp';
  const offsetMin = clampPrayerAnchorOffset(anchor.offsetMin);

  const window = resolvePrayerWindows([...ctx.prayers], ctx.profile, ctx.weekday)
    .find((w) => w.prayer.id === anchor.ref);
  if (!window) return null;

  const buffer = prayerPreBuffer({ adhanLeadMinutes: ctx.profile?.adhanLeadMinutes ?? 0 });
  const rawMinute = anchor.edge === 'before' ? window.startMin - offsetMin : window.endMin + offsetMin;
  const snapped = anchor.edge === 'before'
    ? Math.floor(rawMinute / step) * step
    : Math.round(rawMinute / step) * step;

  if (anchor.edge === 'after' && snapped < window.endMin) {
    return applyBoundary(Math.ceil(rawMinute / step) * step, step, boundary);
  }
  if (anchor.edge === 'before' && offsetMin === firstSafeOffset(buffer, step)) {
    return applyBoundary(lastGridBefore(window.startMin - buffer, step), step, boundary);
  }
  return applyBoundary(snapped, step, boundary);
}

/** Resolves a prayer anchor to a 24-hour "HH:mm" string, or null when unresolvable. */
export function resolvePrayerAnchorTime24(
  anchor: PrayerAnchor,
  ctx: PrayerAnchorContext,
  options?: ResolvePrayerAnchorOptions,
): string | null {
  const min = resolvePrayerAnchorMinutes(anchor, ctx, options);
  return min === null ? null : formatMinutes24h(min);
}

/** Concise RTL Arabic description, e.g. "بعد الفجر بـ 20 د" or "بعد المغرب". */
export function formatPrayerAnchorAr(anchor: PrayerAnchor): string {
  const edge = anchor.edge === 'before' ? 'قبل' : 'بعد';
  const prayer = PRAYER_DURATION_LABELS_AR[anchor.ref];
  const offset = clampPrayerAnchorOffset(anchor.offsetMin);
  return offset === 0 ? `${edge} ${prayer}` : `${edge} ${prayer} بـ ${offset} د`;
}
