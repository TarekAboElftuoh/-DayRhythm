import type { ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import type { DynamicHabit } from '../../types/dayrhythm';
import type { UpcomingHabit } from '../../engines/rhythm/habitUpcoming';
import { EmojiText } from '../EmojiText';

export interface HabitUpcomingListProps {
  upcoming: UpcomingHabit[];
  later: DynamicHabit[];
  canUpdateHabit: boolean;
  onEdit: (habit: DynamicHabit) => void;
}

function daysLabel(days: number): ReactNode {
  if (days === 1) return 'غدًا';
  if (days === 2) return 'بعد يومين';
  return <>بعد <bdi dir="ltr">{days}</bdi> أيام</>;
}

/** Non-daily habits that are not due today: inside their lead window first, then the distant ones. */
export function HabitUpcomingList({ upcoming, later, canUpdateHabit, onEdit }: HabitUpcomingListProps) {
  const groups = [
    { title: 'قادم', rows: upcoming },
    { title: 'مجدولة لاحقاً', rows: later.map((habit) => ({ habit, days: null })) },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className="space-y-4">
      {groups.map(({ title, rows }) => (
        <section key={title} aria-label={title}>
          <h3 className="dr-phone-title text-[13px] font-semibold text-[var(--text-muted)]">
            {title} · <bdi dir="ltr" className="font-mono-tabular">{rows.length}</bdi>
          </h3>
          <ul className="divide-y divide-[var(--border-subtle)]">
            {rows.map(({ habit, days }) => (
              <li key={habit.id} className="flex min-h-12 items-center gap-2 dr-phone-body text-sm">
                <bdi dir="auto" className="min-w-0 flex-1 truncate text-start text-ink">
                  <EmojiText text={habit.title} size={14} />
                </bdi>
                {days !== null && (
                  <span className="shrink-0 dr-phone-meta text-[13px] font-medium text-[var(--dr-aqua)]">{daysLabel(days)}</span>
                )}
                {canUpdateHabit && (
                  <button type="button" className="dr-press grid size-[44px] shrink-0 cursor-pointer place-items-center rounded-xl text-ink"
                    aria-label={`تعديل ${habit.title}`} onClick={() => onEdit(habit)}>
                    <Pencil strokeWidth={1.75} className="size-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
