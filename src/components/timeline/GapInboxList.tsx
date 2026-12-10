import React, { useMemo, useState } from 'react';
import { Square } from 'lucide-react';
import type { DayTask } from '../../types/rhythm/dayTask';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { FluentEmoji } from '../FluentEmoji';
import { sortTasks } from '../dashboard/dayTaskModel';
import { inboxInsertPatch, isTrimmedToFit, type GapSlot } from '../dashboard/useFreeGapPicker';
import { isInboxTask } from '../tasks/newDayTask';

const SEARCH_FROM = 6;

interface Props {
  tasks: DayTask[];
  dateIso: string;
  slot: GapSlot;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onDone: () => void;
}

/** Open inbox tasks; tapping one schedules it at the free slot. */
export const GapInboxList: React.FC<Props> = ({ tasks, dateIso, slot, onPatch, onDone }) => {
  const [query, setQuery] = useState('');
  const inbox = useMemo(() => sortTasks(tasks.filter(isInboxTask)), [tasks]);
  const needle = query.trim().toLowerCase();
  const shown = needle ? inbox.filter((t) => t.title.toLowerCase().includes(needle)) : inbox;

  if (inbox.length === 0) return <p className="py-3 text-center text-xs text-[var(--text-muted)]">الوارد فاضي.</p>;
  return (
    <div className="space-y-2">
      {inbox.length > SEARCH_FROM && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="ابحث في الوارد"
          aria-label="ابحث في الوارد"
          className="w-full min-h-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-black/10 bg-transparent px-3 text-sm outline-none focus:border-[var(--dr-aqua)]"
        />
      )}
      <ul className="max-h-[36dvh] space-y-1.5 overflow-y-auto">
        {shown.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => { onPatch(t.id, inboxInsertPatch(t, dateIso, slot)); onDone(); }}
              className="flex w-full min-h-[44px] items-center gap-2 rounded-xl bg-[#18181B] [html.theme-sun_&]:bg-black/[0.04] px-3 py-2 text-start cursor-pointer"
            >
              {t.emoji ? <FluentEmoji emoji={t.emoji} size={18} /> : <Square strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm"><bdi>{t.title}</bdi></span>
                {isTrimmedToFit(t, slot.lengthMin) && (
                  <span className="block text-xs text-amber-300 [html.theme-sun_&]:text-amber-700">هتتقصّر لـ <bdi dir="ltr">{slot.lengthMin}</bdi> د</span>
                )}
              </span>
              {t.durationMin ? <span className="shrink-0 text-xs text-[var(--text-muted)]">{formatDurationAr(t.durationMin)}</span> : null}
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="py-3 text-center text-xs text-[var(--text-muted)]">مفيش نتائج.</li>}
      </ul>
    </div>
  );
};
