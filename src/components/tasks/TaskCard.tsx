import React, { useRef, useState } from 'react';
import { m, useDragControls } from 'framer-motion';
import { CalendarClock, CheckCircle2, ChevronDown, Circle, GripVertical, Trash2 } from 'lucide-react';
import { previewFamilyBurst } from '../../engines/audio/tones';
import { haptic } from '../../services/hapticBridge';
import type { TaskPriority } from '../../types/rhythm/dayTask';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { subtaskProgress } from '../dashboard/subtaskOps';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
import { useSweep } from '../../hooks/useSweep';
import { QuickDeferRow } from './QuickDeferRow';
import { SubtaskChecklist } from './SubtaskChecklist';
import { TaskMetaChips } from './TaskMetaChips';
import type { TaskCardProps } from './taskTypes';
import { PRIORITY_HEX, PRIORITY_LABEL, PRIORITY_NEXT, rtlSwipeRevealSide, scrubPriority, swipeStage, type SwipeStage } from './taskScrub';

export const TaskCard: React.FC<TaskCardProps> = ({
  task, todayIso, tomorrowIso, showList, onPatch, onRemove,
  onOpen, subtasksOpen, onToggleSubtasks, showDefer, onStartGridDrag, onCompleted, onReopened,
}) => {
  const [stage, setStage] = useState<SwipeStage>('none');
  const [deferOpen, setDeferOpen] = useState(false);
  const controls = useDragControls();
  const { ref: sweepRef, fireSweep } = useSweep<HTMLDivElement>();
  const toggledRef = useRef(false);
  /** A mouse swipe ends in a click on whatever it started on; that click must not act. */
  const swiped = useRef(false);
  const prio = useRef<{ y: number; start: TaskPriority; moved: boolean } | null>(null);

  const toggleDone = () => {
    toggledRef.current = true;
    haptic('click');
    if (!task.completed) {
      previewFamilyBurst('habit_done');
      fireSweep();
      onCompleted?.(task.id);
    } else {
      onReopened?.(task.id);
    }
    setDeferOpen(false);
    onPatch(task.id, { completed: !task.completed });
  };
  const setPriority = (priority: TaskPriority) => { onPatch(task.id, { priority }); haptic('tick'); };
  const progress = subtaskProgress(task.subtasks);
  const bg = stage === 'delete' ? 'bg-rose-500/25 text-rose-300'
    : stage === 'snooze' ? 'bg-sky-500/20 text-sky-300'
    : stage === 'done' ? 'bg-emerald-500/20 text-emerald-300'
    : 'bg-transparent text-transparent';

  return (
    <div ref={sweepRef} className="relative shrink-0 overflow-hidden rounded-2xl">
      <div aria-hidden="true" className={`absolute inset-0 flex items-center gap-1.5 px-4 text-xs font-semibold transition-colors ${rtlSwipeRevealSide(stage) === 'end' ? 'justify-end' : 'justify-start'} ${bg}`}>
        {stage === 'done' && <><CheckCircle2 strokeWidth={1.75} className="h-4 w-4" />{task.completed ? 'إعادة فتح' : 'تم'}</>}
        {stage === 'snooze' && <><CalendarClock strokeWidth={1.75} className="h-4 w-4" />تأجيل لبكرة</>}
        {stage === 'delete' && <><Trash2 strokeWidth={1.75} className="h-4 w-4" />حذف</>}
      </div>

      <MotionMaxScope>
        <m.div
          drag="x" dragListener={false} dragControls={controls} dragDirectionLock dragSnapToOrigin
          dragConstraints={{ left: -190, right: 120 }} dragElastic={0.08}
          onDrag={(_, info) => {
            if (Math.abs(info.offset.x) > 10) swiped.current = true;
            const s = swipeStage(info.offset.x);
            if (s === stage) return;
            if (s === 'snooze') haptic('tick');
            else if (s === 'delete') haptic('click');
            setStage(s);
          }}
          onDragEnd={(_, info) => {
            const s = swipeStage(info.offset.x);
            setStage('none');
            if (s === 'done') toggleDone();
            else if (s === 'snooze') onPatch(task.id, schedulePatch(tomorrowIso, task.scheduledTime));
            else if (s === 'delete') onRemove(task);
          }}
          transition={{ type: 'spring', stiffness: 500, damping: 40 }}
          onPointerDownCapture={() => { swiped.current = false; }}
          onClickCapture={(e) => { if (!swiped.current) return; swiped.current = false; e.stopPropagation(); }}
          onPointerDown={(e) => {
            // 28px edge zone belongs to the system back gesture.
            if (e.clientX >= 28 && e.clientX <= window.innerWidth - 28) controls.start(e);
          }}
          className="relative touch-pan-y rounded-2xl border border-[var(--border-locked)] bg-black text-[var(--text-primary)]"
        >
          <div className={`flex items-stretch ${task.completed ? 'opacity-50' : ''}`}>
            <button
              type="button"
              aria-label={`الأولوية: ${PRIORITY_LABEL[task.priority]}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                prio.current = { y: e.clientY, start: task.priority, moved: false };
              }}
              onPointerMove={(e) => {
                const s = prio.current;
                if (!s) return;
                const dy = e.clientY - s.y;
                if (Math.abs(dy) > 6) s.moved = true;
                const next = scrubPriority(s.start, dy);
                if (s.moved && next !== task.priority) setPriority(next);
              }}
              onPointerUp={() => { if (prio.current && !prio.current.moved) setPriority(PRIORITY_NEXT[task.priority]); prio.current = null; }}
              onPointerCancel={() => { prio.current = null; }}
              onClick={(e) => { if (e.detail === 0) setPriority(PRIORITY_NEXT[task.priority]); }}
              className="flex min-w-[44px] shrink-0 touch-none items-stretch justify-start py-2 ps-2 cursor-ns-resize"
            >
              <span className="w-[3px] rounded-full" style={{ background: PRIORITY_HEX[task.priority] }} />
            </button>

            <button
              type="button"
              onClick={() => { setDeferOpen(false); onOpen(task.id); }}
              className="min-h-[52px] min-w-0 flex-1 py-1.5 text-start cursor-pointer"
            >
              <span className={`block truncate text-sm font-medium ${task.completed ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text-primary)]'}`}>
                {task.emoji && <FluentEmoji emoji={task.emoji} size={15} className="align-[-2px] me-1" />}
                <EmojiText text={task.title} size={15} />
              </span>
              <TaskMetaChips task={task} todayIso={todayIso} tomorrowIso={tomorrowIso} showList={showList} />
            </button>

            {progress.total > 0 && (
              <button
                type="button"
                aria-expanded={subtasksOpen}
                aria-label={subtasksOpen ? 'إخفاء المهام الفرعية' : 'عرض المهام الفرعية'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { haptic('tick'); onToggleSubtasks(task.id); }}
                className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-0.5 px-1.5 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
              >
                <bdi dir="ltr" className="font-mono-tabular text-[11px]">{progress.done}/{progress.total}</bdi>
                <ChevronDown strokeWidth={1.75} className={`h-3.5 w-3.5 transition-transform duration-150 ${subtasksOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            )}

            {showDefer && (
              <button
                type="button"
                aria-expanded={deferOpen}
                aria-label="تأجيل المهمة"
                title="تأجيل"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { haptic('tick'); setDeferOpen((v) => !v); }}
                className={`flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center transition-colors ${
                  deferOpen ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CalendarClock strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {onStartGridDrag && !task.completed && (
              <button
                type="button"
                aria-label="اسحب إلى الجدول"
                title="اسحب إلى الجدول"
                onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); onStartGridDrag(task, e); }}
                className="flex min-w-[44px] shrink-0 touch-none items-center justify-center text-[var(--text-muted)] cursor-grab"
              >
                <GripVertical strokeWidth={1.75} className="h-4 w-4" />
              </button>
            )}

            <button type="button" onClick={toggleDone} className="flex min-w-[48px] shrink-0 items-center justify-center text-[var(--text-muted)] cursor-pointer" aria-label={task.completed ? 'إعادة الفتح' : 'إتمام'}>
              <m.span
                key={String(task.completed)}
                initial={toggledRef.current ? { scale: 0.6 } : false}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 700, damping: 24 }}
                className="inline-flex"
              >
                {task.completed ? <CheckCircle2 strokeWidth={1.75} className="h-5 w-5 text-[var(--dr-success)]" /> : <Circle strokeWidth={1.75} className="h-5 w-5" />}
              </m.span>
            </button>
          </div>
          {showDefer && deferOpen && <QuickDeferRow task={task} todayIso={todayIso} tomorrowIso={tomorrowIso} onPatch={onPatch} onClose={() => setDeferOpen(false)} />}
          {subtasksOpen && progress.total > 0 && <SubtaskChecklist task={task} onPatch={onPatch} />}
        </m.div>
      </MotionMaxScope>
    </div>
  );
};
