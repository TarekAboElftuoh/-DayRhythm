import type { ReactNode } from 'react';

/** Names a group of controls beside the dial. Phones show one short column, so the order speaks for itself there. */
export function HabitFormHeading({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <h3 className="mb-1.5 hidden items-center gap-2 text-[13px] font-semibold leading-5 text-ink lg:flex">
      <span aria-hidden="true" className="inline-flex text-[var(--text-muted)] [&>svg]:size-4">{icon}</span>
      {children}
    </h3>
  );
}
