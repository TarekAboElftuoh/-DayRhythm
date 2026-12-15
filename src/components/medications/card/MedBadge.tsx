import { Check, Clock3, CalendarOff, CircleDot } from 'lucide-react';

export type MedBadgeState = 'due' | 'taken' | 'skipped' | 'upcoming' | 'low-stock';

const states = {
  due: { icon: CircleDot, label: 'حان الموعد' },
  taken: { icon: Check, label: 'اكتملت جرعات اليوم' },
  skipped: { icon: CalendarOff, label: 'لا جرعة مقررة اليوم' },
  upcoming: { icon: Clock3, label: 'جدول اليوم' },
  'low-stock': { icon: Clock3, label: 'جدول اليوم' },
};

export function MedBadge({ state }: { state: MedBadgeState }) {
  const { icon: Icon, label } = states[state];
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${state === 'due' ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)]'}`}>
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      {label}
    </span>
  );
}
