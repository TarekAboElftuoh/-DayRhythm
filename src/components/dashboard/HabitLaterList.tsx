import { useState } from 'react';
import { ChevronDown, Pencil } from 'lucide-react';
import type { DynamicHabit } from '../../types/dayrhythm';
import { EmojiText } from '../EmojiText';
import { HabitReveal } from './HabitReveal';

export interface HabitLaterListProps {
  habits: DynamicHabit[];
  canUpdateHabit: boolean;
  onEdit: (habit: DynamicHabit) => void;
  defaultOpen?: boolean;
}

/** Habits outside their lead window: collapsed by default, so they stay editable without cluttering the list. */
export function HabitLaterList({ habits, canUpdateHabit, onEdit, defaultOpen = false }: HabitLaterListProps) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="pt-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="dr-press flex min-h-[44px] w-full items-center gap-2 border-t border-hairline text-sm font-semibold text-[var(--text-muted)] cursor-pointer">
        <span>مجدولة لاحقاً (<bdi dir="ltr">{habits.length}</bdi>)</span>
        <ChevronDown strokeWidth={1.75} aria-hidden="true"
          className={`ms-auto size-4 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      <HabitReveal>
        {open && (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {habits.map((habit) => (
              <li key={habit.id} className="flex min-h-[44px] items-center gap-2 text-sm">
                <bdi dir="auto" className="min-w-0 flex-1 truncate text-ink">
                  <EmojiText text={habit.title} size={14} />
                </bdi>
                {canUpdateHabit && (
                  <button type="button" className="dr-press grid size-[44px] shrink-0 place-items-center rounded-xl text-ink"
                    aria-label={`تعديل ${habit.title}`} onClick={() => onEdit(habit)}>
                    <Pencil strokeWidth={1.75} className="size-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </HabitReveal>
    </div>
  );
}
