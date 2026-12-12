import React from 'react';
import { GlassButton } from '../ui/GlassButton';

export interface EventTitleFieldProps {
  value: string;
  onChange: (next: string) => void;
  emoji?: string;
  onDismissEmoji?: () => void;
  autoFocus?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  ariaLabel?: string;
}

/** Editable or read-only event title row with optional dismissible leading emoji. */
export const EventTitleField: React.FC<EventTitleFieldProps> = ({
  value,
  onChange,
  emoji,
  onDismissEmoji,
  autoFocus,
  readOnly,
  placeholder = 'عنوان الموعد (مثال: دكتور أو اجتماع)',
  ariaLabel = 'عنوان الموعد',
}) => {
  if (readOnly) {
    return (
      <div className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)]">
        {emoji && (
          <span className="shrink-0 text-lg leading-none" aria-hidden="true">
            {emoji}
          </span>
        )}
        <span className="min-w-0 flex-1 truncate">
          <bdi>{value}</bdi>
        </span>
      </div>
    );
  }

  return (
    <div className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-2 transition-colors focus-within:border-[var(--dr-aqua)]">
      {emoji &&
        (onDismissEmoji ? (
          <GlassButton
            variant="ghost"
            size="icon"
            aria-label="إزالة الإيموجي"
            title="إزالة الإيموجي"
            onClick={onDismissEmoji}
            className="shrink-0 text-lg leading-none"
          >
            {emoji}
          </GlassButton>
        ) : (
          <span className="flex h-11 w-9 shrink-0 items-center justify-center text-lg leading-none" aria-hidden="true">
            {emoji}
          </span>
        ))}
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        className="min-h-11 min-w-0 flex-1 bg-transparent px-2 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
      />
    </div>
  );
};
