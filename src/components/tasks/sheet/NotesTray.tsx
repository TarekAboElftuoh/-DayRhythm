import React from 'react';
import { FileText } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { LinkifiedText, splitLinks } from '../LinkifiedText';
import { taskSheetTokens } from './taskSheetTokens';

export interface NotesPillProps {
  hasNotes: boolean;
  open: boolean;
  onToggle: () => void;
}

/** Ghost pill for toggling notes in the tray pill bar. */
export const NotesPill: React.FC<NotesPillProps> = ({ hasNotes, open, onToggle }) => (
  <button
    type="button"
    aria-expanded={open || hasNotes}
    onClick={() => {
      haptic('tick');
      onToggle();
    }}
    className={open || hasNotes ? taskSheetTokens.chipOn : taskSheetTokens.ghostPill}
  >
    <FileText strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    <span>{hasNotes ? 'ملاحظة' : '+ ملاحظة'}</span>
  </button>
);

export interface NotesTrayProps {
  value: string;
  open: boolean;
  onChange: (next: string) => void;
}

/** Pure-OLED notes textarea with LinkifiedText preview; auto-expands when non-empty. */
export const NotesTray: React.FC<NotesTrayProps> = ({ value, open, onChange }) => {
  if (!open && !value) return null;
  const hasLinks = splitLinks(value).some((s) => s.href);

  return (
    <div className="space-y-3 py-3">
      <textarea
        aria-label="ملاحظات"
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="تفاصيل أو روابط..."
        className={`${taskSheetTokens.field} py-2.5`}
      />
      {hasLinks && (
        <p className="whitespace-pre-wrap dr-phone-meta text-xs text-[var(--text-muted)] [overflow-wrap:anywhere]">
          <LinkifiedText text={value} />
        </p>
      )}
    </div>
  );
};
