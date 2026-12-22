import React, { useRef, useState } from 'react';
import { TextAlignEnd } from 'lucide-react';
import {
  getDefaultCreatedDescription,
  resolveDisplayEventDescription,
} from '../../utils/eventDefaultDescription';
import { LinkifiedText } from '../tasks/LinkifiedText';
import { eventSheetTokens } from './eventSheetTokens';

export interface EventDescriptionRowProps {
  value: string;
  onChange: (next: string) => void;
  title: string;
  readOnly?: boolean;
  /** Optional muted hint shown when empty; never persisted into state. */
  hintText?: string;
  /** Optional display text when readOnly; falls back to resolveDisplayEventDescription. */
  readOnlyFallback?: string;
}

/**
 * Collapsible description field: collapsed 44px row with muted default hint, expanding to 3 rows on tap
 * or whenever value is non-empty. Never writes the hint into controlled state.
 */
export const EventDescriptionRow: React.FC<EventDescriptionRowProps> = ({
  value,
  onChange,
  title,
  readOnly = false,
  hintText,
  readOnlyFallback,
}) => {
  const [expanded, setExpanded] = useState(() => value.trim().length > 0);
  const focusOnExpandRef = useRef(false);
  const isOpen = expanded || value.trim().length > 0;
  const hint = hintText ?? getDefaultCreatedDescription(title);

  if (readOnly) {
    const displayText = readOnlyFallback ?? resolveDisplayEventDescription(title, value);
    return (
      <div className="min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 py-2 dr-phone-meta text-xs leading-relaxed text-[var(--text-muted)]">
        <p className="whitespace-pre-wrap line-clamp-4 [overflow-wrap:anywhere]">
          <LinkifiedText text={displayText} />
        </p>
      </div>
    );
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => {
          focusOnExpandRef.current = true;
          setExpanded(true);
        }}
        className="dr-press flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 py-2 text-start hover:border-[var(--border-active)] cursor-pointer"
      >
        <span className="flex shrink-0 items-center gap-2 dr-phone-meta text-xs font-medium text-ink">
          <TextAlignEnd strokeWidth={1.5} className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
          <span>إضافة وصف</span>
        </span>
        <span className={`min-w-0 truncate ${eventSheetTokens.hint}`}>{hint}</span>
      </button>
    );
  }

  return (
    <textarea
      aria-label="وصف الموعد"
      rows={3}
      autoFocus={focusOnExpandRef.current}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={hint}
      className={eventSheetTokens.field}
    />
  );
};
