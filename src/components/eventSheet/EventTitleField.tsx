import React from 'react';
import { GlassButton } from '../ui/GlassButton';
import { GlassInput } from '../ui/GlassInput';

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
      <div className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 py-2 dr-phone-body text-sm font-semibold text-ink">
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
    <GlassInput
      value={value}
      onValueChange={onChange}
      placeholder={placeholder}
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      start={emoji && (onDismissEmoji ? (
        <GlassButton
          variant="ghost"
          size="icon"
          aria-label="إزالة الإيموجي"
          title="إزالة الإيموجي"
          onClick={onDismissEmoji}
          className="text-lg leading-none"
        >
          {emoji}
        </GlassButton>
      ) : (
        <span className="flex h-11 w-9 items-center justify-center text-lg leading-none" aria-hidden="true">
          {emoji}
        </span>
      ))}
    />
  );
};
