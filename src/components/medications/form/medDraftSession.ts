import type { MedDoseAnchor, MedicationActionProposal, MedicationItem } from '../../../types/dayrhythm';
import { t24ToMin } from '../../dashboard/medLockedAnchors';
import { createEmptyDraft, draftFromMed, toUpdateProposal, type MedDraft } from './medDraft';

export function startDraft(med?: MedicationItem) {
  const initial = med ? draftFromMed(med) : createEmptyDraft();
  const initialPickerMin = snapMin(t24ToMin(initial.times24[0] ?? '') ?? 480);
  return { initial, draft: initial, pickerMin: initialPickerMin };
}

export function snapMin(min: number): number {
  return Math.max(0, Math.min(1435, Math.round(min / 5) * 5));
}

export function withoutAnchor(anchors: Record<string, MedDoseAnchor>, time24: string) {
  if (!anchors[time24]) return anchors;
  const next = { ...anchors };
  delete next[time24];
  return next;
}

/** Only submit fields changed during this edit. Live stock and legacy dose keys can change on another device. */
export function editedMedProposal(med: MedicationItem, initial: MedDraft, draft: MedDraft) {
  const ctx = { fallbackTime24: '' };
  const before = toUpdateProposal(med, initial, ctx);
  const after = toUpdateProposal(med, draft, ctx);
  const patch: MedicationActionProposal = {
    operation: 'update', medicationId: med.id,
    name: draft.name === initial.name ? med.name : draft.name.trim(),
  };
  const copyChanged = <K extends keyof MedicationActionProposal>(key: K) => {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) patch[key] = after[key];
  };
  for (const key of ['time24', 'times24', 'doseAnchors', 'daysOfWeek', 'doseNote', 'fastingPolicy',
    'remainingDoses', 'packSize', 'stripSize', 'refillAlertDays', 'minimumDoseIntervalMinutes'] as const) {
    copyChanged(key);
  }
  return patch;
}

export function medicationIdentityIssue(draft: MedDraft) {
  if (!draft.name.trim()) return 'أدخل اسم الدواء';
  if (draft.name.trim().length > 80) return 'اختصر اسم الدواء إلى 80 حرفًا';
  if (draft.doseNote.trim().length > 120) return 'اختصر تعليمات الجرعة إلى 120 حرفًا';
  return '';
}

export function medicationFormIssue(draft: MedDraft, allowUntimed: boolean, lockedLabel?: string) {
  const identityIssue = medicationIdentityIssue(draft);
  if (identityIssue) return identityIssue;
  if (!draft.times24.length && !allowUntimed) return 'أضف موعد الجرعة إلى الجدول';
  return lockedLabel ? `وقت الجرعة محجوز · ${lockedLabel}` : '';
}
