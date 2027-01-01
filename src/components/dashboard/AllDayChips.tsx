import React from 'react';

/** Events that last the whole day, above the day's schedule. */
export const AllDayChips: React.FC<{ items: ReadonlyArray<{ key: string; title: string }> }> = ({ items }) => (
  items.length === 0 ? null : (
    <div className="flex flex-wrap gap-2">
      {items.map(({ key, title }) => (
        <span key={key} className="rounded-full border border-hairline bg-ink/3 sun:bg-[var(--sun-hover)] px-2 py-1 text-xs text-ink">
          {title} · طوال اليوم
        </span>
      ))}
    </div>
  )
);
