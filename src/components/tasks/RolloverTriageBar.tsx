import React, { useState } from 'react';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { DayTask } from '../../types/rhythm/dayTask';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { overdueDays, selectTriage } from './taskLenses';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
import { OverdueLabel } from './TaskMetaChips';

const countLabel = (n: number): React.ReactNode => {
  if (n === 1) return 'مهمة واحدة مُرحّلة';
  if (n === 2) return 'مهمتان مُرحّلتان';
  return <><bdi dir="ltr">{n}</bdi> {n <= 10 ? 'مهام مُرحّلة' : 'مهمة مُرحّلة'}</>;
};

const action = 'min-h-[44px] min-w-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[#ffffff] px-3 text-xs text-[var(--text-primary)] cursor-pointer transition-colors hover:border-[var(--dr-aqua)]';

/** One calm line for tasks that rolled over; the deadline (`dueDate`) is never moved. */
export const RolloverTriageBar: React.FC<{
  tasks: DayTask[];
  todayIso: string;
  tomorrowIso: string;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
}> = ({ tasks, todayIso, tomorrowIso, onPatch }) => {
  const [open, setOpen] = useState(false);
  const rolled = selectTriage(tasks);
  if (rolled.length === 0) return null;

  const move = (task: DayTask, date: string | undefined) => {
    onPatch(task.id, schedulePatch(date, date ? task.scheduledTime : undefined));
  };

  return (
    <div className="glass-card rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-primary)]">
      <div className="flex items-center gap-1 p-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 px-2 text-start text-xs text-[var(--text-primary)] cursor-pointer">
          <TriangleAlert strokeWidth={1.75} className="h-4 w-4 shrink-0 text-amber-300 [html.theme-sun_&]:text-amber-700" />
          <span className="truncate">{countLabel(rolled.length)}</span>
          <ChevronDown strokeWidth={1.75} className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" onClick={() => { haptic('click'); rolled.forEach((t) => move(t, todayIso)); }} className={action}>
          نقل الكل إلى اليوم
        </button>
      </div>

      {open && (
        <ul className="max-h-[40dvh] overflow-y-auto border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
          {rolled.map((task) => {
            const late = overdueDays(task, todayIso);
            return (
              <li key={task.id} className="space-y-1 px-3 py-2">
                <p className="truncate text-sm text-[var(--text-primary)]">
                  {task.emoji && <FluentEmoji emoji={task.emoji} size={15} className="align-[-2px] me-1" />}
                  <EmojiText text={task.title} size={15} />
                </p>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="me-auto text-xs text-amber-300 [html.theme-sun_&]:text-amber-700">{late > 0 && <OverdueLabel days={late} />}</span>
                  <button type="button" onClick={() => { haptic('tick'); move(task, todayIso); }} className={action}>اليوم</button>
                  <button type="button" onClick={() => { haptic('tick'); move(task, tomorrowIso); }} className={action}>غدًا</button>
                  <button type="button" onClick={() => { haptic('tick'); move(task, undefined); }} className={action}>إلى الوارد</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
