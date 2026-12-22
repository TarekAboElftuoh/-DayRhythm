import { Check, Clock3, CalendarOff, CircleDot, Package } from 'lucide-react';

export type MedBadgeState = 'due' | 'taken' | 'skipped' | 'upcoming' | 'low-stock';

const states = {
  due: { icon: CircleDot, label: 'حان الموعد' },
  taken: { icon: Check, label: 'اكتملت جرعات اليوم' },
  skipped: { icon: CalendarOff, label: 'لا جرعة مقررة اليوم' },
  upcoming: { icon: Clock3, label: 'جدول اليوم' },
  'low-stock': { icon: Package, label: 'مخزون منخفض' },
};

export function MedBadge({ state }: { state: MedBadgeState }) {
  const { icon: Icon, label } = states[state];
  return (
    <span className={`inline-flex items-center gap-1 text-[13px] ${state === 'due' ? 'text-[var(--dr-ink-on-wash)]' : state === 'low-stock' ? 'text-[var(--dr-warning-ink)]' : 'text-[var(--text-muted)]'}`}>
      <Icon aria-hidden="true" className="size-3 shrink-0" />
      {label}
    </span>
  );
}
