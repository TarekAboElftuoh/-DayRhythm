import type { MedDoseAnchor, MedicationItem } from '../../../types/dayrhythm';
import { t24ToMin } from '../../dashboard/medLockedAnchors';
import { createEmptyDraft, draftFromMed } from './medDraft';

export function startDraft(med?: MedicationItem) {
  const initial = med ? draftFromMed(med) : createEmptyDraft();
  const initialPickerMin = snapMin(t24ToMin(initial.times24[0] ?? '') ?? 480);
  return { initial, draft: initial, initialPickerMin, pickerMin: initialPickerMin, settledPickerMin: initialPickerMin };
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
