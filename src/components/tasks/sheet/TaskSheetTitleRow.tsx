import React, { useState } from 'react';
import { Pin, X } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import type { TaskPriority } from '../../../types/rhythm/dayTask';
import { PriorityFlag } from './PriorityFlag';
import { taskSheetTokens } from './taskSheetTokens';

export interface TaskSheetTitleRowProps {
  title: string;
  onTitleChange: (next: string) => void;
  onSubmit: () => void;
  isEdit: boolean;
  shownEmoji: string;
  onEmojiChange: (next: string) => void;
  onDismissEmoji: () => void;
  priority: TaskPriority;
  onPriorityChange: (next: TaskPriority) => void;
}

/** Habits-style title input with inline-start emoji tap target and inline-end PriorityFlag. */
export const TaskSheetTitleRow: React.FC<TaskSheetTitleRowProps> = ({
  title,
  onTitleChange,
  onSubmit,
  isEdit,
  shownEmoji,
  onEmojiChange,
  onDismissEmoji,
  priority,
  onPriorityChange,
}) => {
  const [emojiOpen, setEmojiOpen] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex min-h-11 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] focus-within:border-[var(--dr-aqua)]/50">
        <button
          type="button"
          aria-expanded={emojiOpen}
          aria-label={shownEmoji ? 'تغيير أو إزالة الإيموجي' : 'إضافة إيموجي'}
          title={shownEmoji ? 'تغيير أو إزالة الإيموجي' : 'إضافة إيموجي'}
          onClick={() => {
            haptic('tick');
            setEmojiOpen((v) => !v);
          }}
          className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-base leading-none text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--accent-primary)]/10"
        >
          {shownEmoji || <Pin strokeWidth={1.75} className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />}
        </button>

        <input
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && title.trim()) {
              e.preventDefault();
              onSubmit();
            }
          }}
          autoFocus={!isEdit}
          placeholder="عنوان المهمة..."
          aria-label="عنوان المهمة"
          enterKeyHint="done"
          className="min-h-11 min-w-0 flex-1 bg-transparent py-2 text-sm font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
        />

        <PriorityFlag priority={priority} onChange={onPriorityChange} />
      </div>

      {emojiOpen && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={shownEmoji}
            onChange={(e) => {
              const trimmed = e.target.value.trim();
              if (!trimmed) {
                onDismissEmoji();
              } else {
                const seg = Array.from(trimmed).slice(0, 2).join('');
                onEmojiChange(seg);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                setEmojiOpen(false);
              }
            }}
            data-esc-local=""
            aria-label="إيموجي المهمة"
            placeholder="اكتب أو الصق إيموجي..."
            className={`${taskSheetTokens.field} min-w-0 flex-1 text-xs`}
          />
          {shownEmoji && (
            <button
              type="button"
              onClick={() => {
                haptic('tick');
                onDismissEmoji();
                setEmojiOpen(false);
              }}
              aria-label="إزالة الإيموجي"
              className={taskSheetTokens.chip}
            >
              <X strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
              <span>مسح</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
