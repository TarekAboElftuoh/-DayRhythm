import React, { useRef, useState } from 'react';
import { AnimatePresence, m, useDragControls } from 'framer-motion';
import { CalendarClock, CheckCircle2, Circle, GripVertical, Trash2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import { previewFamilyBurst } from '../../engines/audio/tones';
import type { TaskPriority } from '../../types/rhythm/dayTask';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { TaskCardEditor } from './TaskCardEditor';
import { TaskMetaChips } from './TaskMetaChips';
import type { TaskCardProps } from './taskTypes';
import { PRIORITY_HEX, PRIORITY_LABEL, PRIORITY_NEXT, rtlSwipeRevealSide, scrubPriority, swipeStage, type SwipeStage } from './taskScrub';

export const TaskCard: React.FC<TaskCardProps> = ({
  task, lists, dates, todayIso, tomorrowIso, showList, onPatch, onRemove, onAddList, open, onToggleOpen, anchors, busy, onStartGridDrag,
}) => {
  const [stage, setStage] = useState<SwipeStage>('none');
  const controls = useDragControls();
  /** A mouse swipe ends in a click on whatever it started on; that click must not act. */
  const swiped = useRef(false);

  const toggleDone = () => {
    haptic('click');
    if (!task.completed) previewFamilyBurst('habit_done');
    onPatch(task.id, { completed: !task.completed });
  };

  // Priority strip: tap cycles, vertical drag scrubs.
  const prio = useRef<{ y: number; start: TaskPriority; moved: boolean } | null>(null);
  const setPriority = (priority: TaskPriority) => { onPatch(task.id, { priority }); haptic('tick'); };

  const bg =
    stage === 'delete' ? 'bg-rose-500/25 text-rose-300'
      : stage === 'snooze' ? 'bg-sky-500/20 text-sky-300'
        : stage === 'done' ? 'bg-emerald-500/20 text-emerald-300'
          : 'bg-transparent text-transparent';

  return (
    <div className="relative shrink-0 overflow-hidden rounded-2xl">
      {/* swipe reveal layer */}
      <div aria-hidden="true" className={`absolute inset-0 flex items-center gap-1.5 px-4 text-xs font-semibold transition-colors ${rtlSwipeRevealSide(stage) === 'end' ? 'justify-end' : 'justify-start'} ${bg}`}>
        {stage === 'done' && <><CheckCircle2 strokeWidth={1.75} className="h-4 w-4" />{task.completed ? 'إعادة فتح' : 'تم'}</>}
        {stage === 'snooze' && <><CalendarClock strokeWidth={1.75} className="h-4 w-4" />تأجيل لبكرة</>}
        {stage === 'delete' && <><Trash2 strokeWidth={1.75} className="h-4 w-4" />حذف</>}
      </div>

      <MotionMaxScope>
        <m.div
          drag="x"
          dragListener={false}
          dragControls={controls}
          dragDirectionLock
          dragSnapToOrigin
          dragConstraints={{ left: -190, right: 120 }}
          dragElastic={0.08}
          onDrag={(_, info) => {
            // Above tap jitter.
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
          onClickCapture={(e) => {
            if (!swiped.current) return;
            swiped.current = false;
            e.stopPropagation();
          }}
          onPointerDown={(e) => {
            // 28px edge zone belongs to the system back gesture.
            if (e.clientX >= 28 && e.clientX <= window.innerWidth - 28) controls.start(e);
          }}
          className="relative touch-pan-y rounded-2xl border border-white/15 bg-black"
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
              onPointerUp={() => {
                if (prio.current && !prio.current.moved) setPriority(PRIORITY_NEXT[task.priority]);
                prio.current = null;
              }}
              onPointerCancel={() => { prio.current = null; }}
              // Keyboard activation has no pointer sequence.
              onClick={(e) => { if (e.detail === 0) setPriority(PRIORITY_NEXT[task.priority]); }}
              className="flex min-w-[44px] shrink-0 touch-none items-stretch justify-start py-2 ps-2 cursor-ns-resize"
            >
              <span className="w-[3px] rounded-full" style={{ background: PRIORITY_HEX[task.priority] }} />
            </button>

            <button type="button" aria-expanded={open} onClick={() => onToggleOpen(task.id)} className="min-h-[52px] min-w-0 flex-1 py-1.5 text-start cursor-pointer">
              <span className={`block truncate text-sm font-medium ${task.completed ? 'text-zinc-400 line-through' : 'text-zinc-100'}`}>
                {task.emoji ? `${task.emoji} ` : ''}{task.title}
              </span>
              <TaskMetaChips task={task} todayIso={todayIso} tomorrowIso={tomorrowIso} showList={showList} />
            </button>

            {onStartGridDrag && !task.completed && (
              <button
                type="button"
                aria-label="اسحب إلى الجدول"
                title="اسحب إلى الجدول"
                onPointerDown={(e) => {
                  // Not a swipe, and no text selection while the ghost follows the pointer.
                  e.stopPropagation();
                  e.preventDefault();
                  onStartGridDrag(task, e);
                }}
                className="flex min-w-[44px] shrink-0 touch-none items-center justify-center text-zinc-500 cursor-grab"
              >
                <GripVertical strokeWidth={1.75} className="h-4 w-4" />
              </button>
            )}

            <button type="button" onClick={toggleDone} className="flex min-w-[48px] shrink-0 items-center justify-center text-zinc-400 cursor-pointer" aria-label={task.completed ? 'إعادة الفتح' : 'إتمام'}>
              {task.completed
                ? <CheckCircle2 strokeWidth={1.75} className="h-5 w-5 text-[var(--dr-success)]" />
                : <Circle strokeWidth={1.75} className="h-5 w-5" />}
            </button>
          </div>

          <AnimatePresence initial={false}>
            {open && (
              <m.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                className="overflow-hidden"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <div className="px-3 pb-3">
                  <TaskCardEditor task={task} lists={lists} dates={dates} todayIso={todayIso} onPatch={onPatch} onClose={() => onToggleOpen(task.id)} onAddList={onAddList} anchors={anchors} busy={busy} />
                </div>
              </m.div>
            )}
          </AnimatePresence>
        </m.div>
      </MotionMaxScope>
    </div>
  );
};
