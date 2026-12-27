import { formatMinutes24h } from '../../../engines/prayerEngine';
import { resolveScheduledMedAnchorMinutes, type MedAnchorContext } from '../../../engines/rhythm/medAnchorEdge';
import { estimateCourseEnd } from '../../../engines/rhythm/medCardSelectors';
import type {
  MedDoseAnchor,
  MedicationActionProposal,
  MedicationFastingPolicy,
  MedicationItem,
} from '../../../types/dayrhythm';

export const MAX_DOSES = 6;
export const MAX_STOCK = 500;
export const UNTRACKED_STOCK = -1;
export const DEFAULT_REFILL_ALERT_DAYS = 3;

type CourseEndSource = NonNullable<MedicationItem['courseEndSource']>;

export interface MedDraft {
  name: string;
  doseNote: string;
  times24: string[];
  doseAnchors: Record<string, MedDoseAnchor>;
  daysOfWeek: number[];
  fastingPolicy: MedicationFastingPolicy;
  /** Raw stock text; '' = untracked. */
  remainingDoses: string;
  packSize: number;
  stripSize: number;
  refillAlertDays: number;
  courseEndDate: string;
  courseEndSource?: CourseEndSource;
  /** User-entered minimum spacing between doses in minutes ('' = unset, never suggested by app). */
  minimumDoseIntervalMinutes?: string;
}

/** Same shape the dashboard `onAddMedication` prop accepts. */
export interface MedAddInput {
  name: string;
  time24: string;
  times24: string[];
  doseAnchors: Record<string, MedDoseAnchor>;
  daysOfWeek: number[];
  fastingPolicy: MedicationFastingPolicy;
  doseNote: string;
  courseEndDate: string;
  remainingDoses: number;
  totalDoses: number;
  packSize: number;
  stripSize: number;
  refillAlertDays: number;
  minimumDoseIntervalMinutes?: number | null;
}

export interface MedSaveContext {
  /** Cairo YYYY-MM-DD, for the stock-based course-end estimate (add only). */
  todayIso: string;
  /** Picker time used when no dose chip was added. */
  fallbackTime24: string;
}

export function createEmptyDraft(): MedDraft {
  return {
    name: '',
    doseNote: '',
    times24: [],
    doseAnchors: {},
    daysOfWeek: [],
    fastingPolicy: 'auto-nearest',
    remainingDoses: '',
    packSize: 30,
    stripSize: 10,
    refillAlertDays: DEFAULT_REFILL_ALERT_DAYS,
    courseEndDate: '',
  };
}

export function draftFromMed(med: MedicationItem): MedDraft {
  const times24 = med.times24 && med.times24.length > 0 ? [...med.times24] : med.time24 ? [med.time24] : [];
  const tracked = typeof med.remainingDoses === 'number' && med.remainingDoses >= 0;
  return {
    name: med.name,
    doseNote: med.doseNote ?? '',
    times24,
    doseAnchors: { ...med.doseAnchors },
    daysOfWeek: [...(med.daysOfWeek ?? [])],
    fastingPolicy: med.fastingPolicy ?? 'auto-nearest',
    remainingDoses: tracked ? String(med.remainingDoses) : '',
    packSize: med.packSize ?? 30,
    stripSize: med.stripSize ?? 10,
    refillAlertDays: med.refillAlertDays ?? DEFAULT_REFILL_ALERT_DAYS,
    courseEndDate: med.courseEndDate ?? '',
    ...(med.courseEndSource ? { courseEndSource: med.courseEndSource } : {}),
    ...(typeof med.minimumDoseIntervalMinutes === 'number' && med.minimumDoseIntervalMinutes > 0
      ? { minimumDoseIntervalMinutes: String(Math.round(med.minimumDoseIntervalMinutes)) }
      : {}),
  };
}

const sortedNums = (xs: readonly number[]): number[] => [...xs].sort((a, b) => a - b);
const sortedStrs = (xs: readonly string[]): string[] => [...xs].sort();

function normalize(d: MedDraft) {
  return {
    name: d.name.trim(),
    doseNote: d.doseNote.trim(),
    times24: sortedStrs(d.times24),
    doseAnchors: sortedStrs(Object.keys(d.doseAnchors)).map((key) => {
      const { ref, edge, offsetMin } = d.doseAnchors[key];
      return [key, ref, edge, offsetMin];
    }),
    daysOfWeek: sortedNums(d.daysOfWeek),
    fastingPolicy: d.fastingPolicy,
    remainingDoses: d.remainingDoses.trim(),
    packSize: d.packSize,
    stripSize: d.stripSize,
    refillAlertDays: d.refillAlertDays,
    courseEndDate: d.courseEndDate,
    courseEndSource: d.courseEndSource ?? null,
    minimumDoseIntervalMinutes: (d.minimumDoseIntervalMinutes ?? '').trim(),
  };
}

/** True when the user changed anything (trim + order insensitive) — drives the back-press guard. */
export function isDraftDirty(draft: MedDraft, initial: MedDraft): boolean {
  return JSON.stringify(normalize(draft)) !== JSON.stringify(normalize(initial));
}

export function draftDoseTime24(doseKey: string, anchors: MedDraft['doseAnchors'], ctx?: MedAnchorContext): string {
  const anchor = anchors[doseKey];
  const min = anchor && ctx ? resolveScheduledMedAnchorMinutes(anchor, ctx) : null;
  return min === null ? doseKey : formatMinutes24h(min);
}

/** Blank → -1 (untracked); else round + clamp 0..500; non-finite → -1. Mirrors the legacy forms. */
export function parseStock(raw: string): number {
  if (!raw.trim()) return UNTRACKED_STOCK;
  const n = Math.max(0, Math.min(MAX_STOCK, Math.round(Number(raw))));
  return Number.isFinite(n) ? n : UNTRACKED_STOCK;
}

function finalTimes(draft: MedDraft, ctx: MedSaveContext): string[] {
  const times = draft.times24.length > 0 ? draft.times24 : ctx.fallbackTime24 ? [ctx.fallbackTime24] : [];
  return times.slice(0, MAX_DOSES);
}

function doseSettings(draft: MedDraft, times24: string[]) {
  const doseAnchors: MedDraft['doseAnchors'] = {};
  for (const time24 of times24) {
    const anchor = draft.doseAnchors[time24];
    if (anchor) doseAnchors[time24] = anchor;
  }
  return { doseAnchors, packSize: draft.packSize, stripSize: draft.stripSize };
}

/** Blank → null; else round + clamp 5..2880 min. */
export function parseMinimumDoseInterval(raw: string | undefined): number | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const n = Math.round(Number(trimmed));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.max(5, Math.min(2880, n));
}

export function toAddInput(draft: MedDraft, ctx: MedSaveContext): MedAddInput {
  const times24 = finalTimes(draft, ctx);
  const stock = parseStock(draft.remainingDoses);
  const spacing = parseMinimumDoseInterval(draft.minimumDoseIntervalMinutes);
  return {
    name: draft.name.trim(),
    time24: times24[0] ?? '',
    times24,
    ...doseSettings(draft, times24),
    daysOfWeek: draft.daysOfWeek,
    fastingPolicy: draft.fastingPolicy,
    doseNote: draft.doseNote.trim(),
    courseEndDate: estimateCourseEnd(draft.remainingDoses, times24.length, draft.daysOfWeek, ctx.todayIso),
    remainingDoses: stock,
    totalDoses: stock,
    refillAlertDays: draft.refillAlertDays,
    ...(spacing !== null ? { minimumDoseIntervalMinutes: spacing } : {}),
  };
}

/**
 * Update payload. `totalDoses` is never sent. The stock-based estimate is NOT sent as a course end
 * (legacy controller dropped it); only a sourced end (user/gemini) is, so `mergeCourseEnd` keeps
 * real ends and clears old stock guesses.
 */
export function toUpdateProposal(
  med: Pick<MedicationItem, 'id' | 'minimumDoseIntervalMinutes'>,
  draft: MedDraft,
  ctx: Pick<MedSaveContext, 'fallbackTime24'>
): MedicationActionProposal {
  const times24 = finalTimes(draft, { ...ctx, todayIso: '' });
  const sourced = draft.courseEndSource && draft.courseEndDate;
  const spacing = parseMinimumDoseInterval(draft.minimumDoseIntervalMinutes);
  const sendSpacing = spacing !== null || (typeof med.minimumDoseIntervalMinutes === 'number' && med.minimumDoseIntervalMinutes > 0);
  return {
    operation: 'update',
    medicationId: med.id,
    name: draft.name.trim(),
    time24: times24[0] ?? '',
    times24,
    ...doseSettings(draft, times24),
    daysOfWeek: draft.daysOfWeek,
    fastingPolicy: draft.fastingPolicy,
    doseNote: draft.doseNote.trim(),
    courseEndDate: sourced ? draft.courseEndDate : undefined,
    ...(sourced ? { courseEndSource: draft.courseEndSource } : {}),
    remainingDoses: parseStock(draft.remainingDoses),
    refillAlertDays: draft.refillAlertDays,
    ...(sendSpacing ? { minimumDoseIntervalMinutes: spacing } : {}),
  };
}
