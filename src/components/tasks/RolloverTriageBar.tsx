import React, { useState } from 'react';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import { Reveal } from '../ui/Reveal';
import { offerUndo } from '../ui/undoStore';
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

const action = 'dr-press min-h-[44px] min-w-[44px] rounded-xl border border-hairline bg-well px-3 dr-phone-meta text-xs text-ink cursor-pointer transition-colors hover:border-[var(--dr-aqua)]';

/** One calm line for tasks that rolled over; the deadline (`dueDate`) is never moved. */
export const RolloverTriageBar: React.FC<{
  tasks: DayTask[];
  todayIso: string;
  tomorrowIso: string;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
}> = ({ tasks, todayIso, tomorrowIso, onPatch }) => {
  const [open, setOpen] = useState(false);
  const rolled = selectTriage(tasks);

  const move = (task: DayTask, date: string | undefined) => {
    onPatch(task.id, schedulePatch(date, date ? task.scheduledTime : undefined));
  };

  const moveAll = () => {
    haptic('click');
    const before = rolled.map(({ id, scheduledDate, scheduledTime, rolledOver }) => ({ id, patch: { scheduledDate, scheduledTime, rolledOver } }));
    rolled.forEach((t) => move(t, todayIso));
    offerUndo({
      id: `rollover-${Date.now()}`,
      label: before.length === 1 ? 'نُقلت مهمة إلى اليوم' : before.length === 2 ? 'نُقلت مهمتان إلى اليوم' : `نُقلت ${before.length} ${before.length <= 10 ? 'مهام' : 'مهمة'} إلى اليوم`,
      onUndo: () => before.forEach(({ id, patch }) => onPatch(id, patch)),
    });
  };

  return (
    <Reveal show={rolled.length > 0} className="mb-0">
    <div className="mb-3 bg-well rounded-2xl border border-hairline text-ink">
      <div className="flex items-center gap-1 p-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="dr-press flex min-h-[44px] min-w-0 flex-1 items-center gap-2 px-2 text-start dr-phone-meta text-xs text-ink cursor-pointer">
          <TriangleAlert strokeWidth={1.75} className="h-4 w-4 shrink-0 text-amber-300 sun:text-amber-700" />
          <span className="truncate">{countLabel(rolled.length)}</span>
          <ChevronDown strokeWidth={1.75} className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <button type="button" onClick={moveAll} className={action}>
          نقل الكل إلى اليوم
        </button>
      </div>

      <Reveal show={open}>
        <ul className="max-h-[40dvh] overflow-y-auto border-t border-hairline">
          {rolled.map((task) => {
            const late = overdueDays(task, todayIso);
            return (
              <li key={task.id} className="space-y-1 px-3 py-2">
                <p className="line-clamp-2 break-words dr-phone-body text-sm text-ink">
                  {task.emoji && <FluentEmoji emoji={task.emoji} size={15} className="align-[-2px] me-1" />}
                  <EmojiText text={task.title} size={15} />
                </p>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="me-auto dr-phone-meta text-xs text-amber-300 sun:text-amber-700">{late > 0 && <OverdueLabel days={late} />}</span>
                  <button type="button" onClick={() => { haptic('tick'); move(task, todayIso); }} className={action}>اليوم</button>
                  <button type="button" onClick={() => { haptic('tick'); move(task, tomorrowIso); }} className={action}>غدًا</button>
                  <button type="button" onClick={() => { haptic('tick'); move(task, undefined); }} className={action}>إلى الوارد</button>
                </div>
              </li>
            );
          })}
        </ul>
      </Reveal>
    </div>
    </Reveal>
  );
};
