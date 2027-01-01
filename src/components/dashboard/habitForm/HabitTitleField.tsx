import React from 'react';
import { Moon, Pin } from 'lucide-react';
import { splitLeadingEmoji } from '../../../services/api/blockDisplay';
import { FluentEmoji } from '../../FluentEmoji';

export interface HabitTitleFieldProps {
  habitTitle: string;
  setHabitTitle: (value: string) => void;
  emoji: string;
  isEditing: boolean;
  skipsFasting: boolean;
  onToggleSkipFasting: () => void;
}

export const HabitTitleField: React.FC<HabitTitleFieldProps> = ({
  habitTitle,
  setHabitTitle,
  emoji,
  isEditing,
  skipsFasting,
  onToggleSkipFasting,
}) => {
  const typedEmoji = splitLeadingEmoji(habitTitle, '').emoji;
  // A title that already starts with its emoji shows the pin instead, so the glyph never appears twice.
  const leadEmoji = typedEmoji ? '' : emoji;
  return (
    <div className="flex gap-1.5 lg:col-start-2 lg:row-start-1">
      <div className="relative min-w-0 flex-1">
      <span
        aria-hidden="true"
        className="absolute start-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-base text-[var(--text-muted)]"
      >
        {leadEmoji ? <FluentEmoji emoji={leadEmoji} size={18} /> : <Pin size={16} strokeWidth={1.5} aria-hidden="true" />}
      </span>
      <input
        type="text"
        value={habitTitle}
        maxLength={100}
        onChange={(e) => setHabitTitle(e.target.value)}
        placeholder="مثال: مشي صباحي أو قراءة 20 صفحة"
        className="w-full min-h-11 rounded-xl border border-hairline bg-[var(--bg-surface)] ps-11 pe-3 py-2 text-base font-semibold text-ink placeholder:font-normal placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)]/50"
      />
      </div>
      <button
        type="button"
        aria-pressed={skipsFasting}
        aria-label="تخطي أيام الصيام"
        title="تخطي أيام الصيام"
        onClick={onToggleSkipFasting}
        className={`dr-press min-h-11 w-11 shrink-0 rounded-xl border flex items-center justify-center text-sm cursor-pointer transition-colors ${
          skipsFasting
            ? 'dr-chosen text-[var(--dr-ink-on-wash)]'
            : 'glass-btn'
        }`}
      >
        <Moon size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
};
