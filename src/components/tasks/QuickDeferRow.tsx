import React from 'react';
import { CalendarOff, CalendarPlus } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { DayTask } from '../../types/rhythm/dayTask';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { CreateEventDatePicker } from '../dashboard/CreateEventDatePicker';
import { schedulePatch } from '../dashboard/dayTaskModel';

export interface QuickDeferRowProps {
  task: DayTask;
  todayIso: string;
  tomorrowIso: string;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onClose: () => void;
}

const chipCls =
  'flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[#ffffff] px-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--dr-aqua)]';

/** Inline expandable defer row under a Today task card. Always preserves dueDate via schedulePatch. */
export const QuickDeferRow: React.FC<QuickDeferRowProps> = ({
  task, todayIso, tomorrowIso, onPatch, onClose,
}) => {
  useBackPressHandler(true, onClose, 'tab');

  const deferTo = (dateIso: string | undefined) => {
    haptic('tick');
    onPatch(task.id, schedulePatch(dateIso, dateIso ? task.scheduledTime : undefined));
    onClose();
  };

  return (
    <div
      role="region"
      aria-label="تأجيل المهمة"
      onPointerDown={(e) => e.stopPropagation()}
      className="flex items-center gap-1.5 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-2"
    >
      <button type="button" onClick={() => deferTo(tomorrowIso)} className={chipCls}>
        <CalendarPlus strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
        <span>غداً</span>
      </button>

      <div className="min-h-11 flex-1 [&>div]:h-11 [&>div>button]:border-white/10 [html.theme-sun_&>div>button]:border-[var(--sun-hairline)] [&>div>button]:bg-black [html.theme-sun_&>div>button]:bg-[#ffffff] [&>div>button]:font-sans [&>div>button]:font-medium">
        <CreateEventDatePicker
          value={task.scheduledDate || tomorrowIso}
          todayIso={todayIso}
          label="يوم آخر"
          onPick={(iso) => deferTo(iso)}
        />
      </div>

      <button type="button" onClick={() => deferTo(undefined)} className={chipCls}>
        <CalendarOff strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <span>بدون موعد</span>
      </button>
    </div>
  );
};
