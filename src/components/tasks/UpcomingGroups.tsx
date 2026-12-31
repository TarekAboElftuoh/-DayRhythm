import React from 'react';
import { AnimatePresence } from 'framer-motion';
import type { DayTask } from '../../types/rhythm/dayTask';
import { formatArabicShortDate, parseIsoUtc } from '../medications/chartHelpers';
import type { UpcomingGroup } from './taskTypes';

/** Date sections for the القادم lens. */
export const UpcomingGroups: React.FC<{ groups: UpcomingGroup[]; renderTask: (task: DayTask) => React.ReactNode }> = ({ groups, renderTask }) => (
  <AnimatePresence initial={false} propagate>
    {groups.map((group) => (
      <section key={group.dateIso} aria-label={group.labelAr} className="space-y-1.5">
        <h3 className="flex items-center gap-2 px-1 pt-1 dr-phone-body text-xs font-semibold text-ink">
          <span>{group.labelAr}</span>
          {!/\d/.test(group.labelAr) && <span className="dr-phone-meta font-normal text-[var(--text-muted)]">{formatArabicShortDate(parseIsoUtc(group.dateIso))}</span>}
          <span aria-hidden="true" className="h-px flex-1 bg-hairline" />
          <span className="font-mono-tabular dr-phone-meta font-normal text-[var(--text-muted)]">{group.tasks.length}</span>
        </h3>
        <AnimatePresence initial={false} propagate>{group.tasks.map(renderTask)}</AnimatePresence>
      </section>
    ))}
  </AnimatePresence>
);
