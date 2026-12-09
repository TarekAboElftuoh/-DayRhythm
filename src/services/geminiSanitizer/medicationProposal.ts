import { sanitizeDoseAnchors, sanitizeMedicationSize } from '../../firebase/medSanitizers';
import type { MedicationActionProposal } from '../../types/dayrhythm';

export function sanitizeMedicationProposal(raw: unknown): MedicationActionProposal | null {
  if (!raw || typeof raw !== 'object' || !('name' in raw) || typeof raw.name !== 'string'
    || !('operation' in raw)) return null;
  const { name, operation } = raw;
  if (operation !== 'add' && operation !== 'update' && operation !== 'mark_taken' && operation !== 'remove') return null;

  const packSize = sanitizeMedicationSize('packSize' in raw ? raw.packSize : undefined, 500);
  const stripSize = sanitizeMedicationSize('stripSize' in raw ? raw.stripSize : undefined, 100);
  const anchors = 'doseAnchors' in raw ? raw.doseAnchors : undefined;
  const entries: unknown[] = Array.isArray(anchors) ? anchors : [];
  const anchorMap = Array.isArray(anchors)
    ? Object.fromEntries(entries.flatMap((entry) => (
      entry && typeof entry === 'object' && 'time24' in entry && typeof entry.time24 === 'string'
        ? [[entry.time24, entry]]
        : []
    )))
    : anchors;
  const times = 'times24' in raw && Array.isArray(raw.times24)
    ? raw.times24.filter((time): time is string => typeof time === 'string').map((time) => time.trim()).slice(0, 6)
    : [];
  const single = 'time24' in raw && typeof raw.time24 === 'string' ? raw.time24.trim() : undefined;
  const keys = times.length ? times : single ? [single] : undefined;
  const sanitized = sanitizeDoseAnchors(anchorMap, keys);
  const explicitlyEmpty = anchors && typeof anchors === 'object' && Object.keys(anchors).length === 0;
  const doseAnchors = sanitized ?? (explicitlyEmpty ? {} : undefined);

  return { ...raw, name, operation, packSize, stripSize, doseAnchors };
}
