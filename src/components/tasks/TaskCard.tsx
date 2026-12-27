import React, { useRef, useState } from 'react';
import { AnimatePresence, m, useDragControls, useReducedMotion } from 'framer-motion';
import { CalendarClock, CircleCheck, ChevronDown, GripVertical, Trash2 } from 'lucide-react';
import { previewFamilyBurst } from '../../engines/audio/tones';
import { haptic } from '../../services/hapticBridge';
import type { TaskPriority } from '../../types/rhythm/dayTask';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { subtaskProgress } from '../dashboard/subtaskOps';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
import { useSweep } from '../../hooks/useSweep';
import { CompletionCheckIcon, InkStrikeTitle } from '../ui/CompletionInk';
import { GlassCounter } from '../ui/GlassCounter';
import { QuickDeferRow } from './QuickDeferRow';
import { SubtaskChecklist } from './SubtaskChecklist';
import { TaskMetaChips } from './TaskMetaChips';
import type { TaskCardProps } from './taskTypes';
import { canStartTaskGesture, PRIORITY_HEX, PRIORITY_LABEL, PRIORITY_NEXT, rtlSwipeRevealSide, scrubPriority, swipeStage, type SwipeStage } from './taskScrub';

const TaskTitle = ({ title }: { title: string }) => (
  <bdi dir="auto">
    {title.split(/([\p{Script=Latin}0-9]+(?:[ .:/_+-][\p{Script=Latin}0-9]+)*)/u).map((part, i) =>
      i % 2 ? <bdi key={i} dir="ltr">{part}</bdi> : <EmojiText key={i} text={part} size={15} />)}
  </bdi>
);

export const TaskCard: React.FC<TaskCardProps & { completionHeld?: boolean; onSchedule?: (id: string) => void }> = ({
  task, todayIso, tomorrowIso, showList, onPatch, onRemove, onSchedule,
  onOpen, subtasksOpen, onToggleSubtasks, showDefer, onStartGridDrag, onCompleted, onReopened, completionHeld = false,
}) => {
  const [stage, setStage] = useState<SwipeStage>('none');
  const [deferOpen, setDeferOpen] = useState(false);
  const reduced = !!useReducedMotion();
  const drawerTransition = reduced ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const };
  const controls = useDragControls();
  const { ref: sweepRef, fireSweep } = useSweep<HTMLDivElement>();
  /** A mouse swipe ends in a click on whatever it started on; that click must not act. */
  const swiped = useRef(false);
  const prio = useRef<{ y: number; start: TaskPriority; moved: boolean } | null>(null);

  const toggleDone = () => {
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
  const canDrag = onStartGridDrag && (!task.completed || completionHeld);
  const hasActions = progress.total > 0 || showDefer || canDrag;
  const metaId = React.useId();
  const meta = <TaskMetaChips task={task} todayIso={todayIso} tomorrowIso={tomorrowIso} showList={showList} />;
  const bg = stage === 'delete' ? 'bg-rose-500/25 text-rose-300'
    : stage === 'snooze' ? 'bg-sky-500/20 text-sky-300'
    : stage === 'done' ? 'bg-emerald-500/20 text-emerald-300'
    : 'bg-transparent text-transparent';

  return (
    <div ref={sweepRef} className="@container relative min-w-0 shrink-0 overflow-hidden rounded-2xl">
      <div aria-hidden="true" className={`absolute inset-0 flex items-center gap-2 px-4 dr-phone-meta text-[13px] font-semibold transition-colors ${rtlSwipeRevealSide(stage) === 'end' ? 'justify-end' : 'justify-start'} ${bg}`}>
        {stage === 'done' && <><CircleCheck strokeWidth={1.75} className="h-4 w-4" />{task.completed ? 'إعادة فتح' : 'تم'}</>}
        {stage === 'snooze' && <><CalendarClock strokeWidth={1.75} className="h-4 w-4" />تأجيل إلى الغد</>}
        {stage === 'delete' && <><Trash2 strokeWidth={1.75} className="h-4 w-4" />حذف</>}
      </div>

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
        onDragEnd={(event, info) => {
          const s = swipeStage(info.offset.x);
          setStage('none');
          if (event.type === 'pointercancel') return;
          if (s === 'done') toggleDone();
          else if (s === 'snooze') onPatch(task.id, schedulePatch(tomorrowIso, task.scheduledTime));
          else if (s === 'delete') onRemove(task);
        }}
        transition={{ type: 'spring', stiffness: 500, damping: 40 }}
        onPointerDownCapture={() => { swiped.current = false; }}
        onClickCapture={(e) => { if (!swiped.current || e.detail === 0) return; swiped.current = false; e.stopPropagation(); }}
        onPointerDown={(e) => {
          if (canStartTaskGesture(e, window.innerWidth)) controls.start(e);
        }}
        className="dr-press dr-press--flat relative touch-pan-y rounded-2xl border glass-task text-ink"
      >
        <div className="grid grid-cols-[44px_minmax(0,1fr)_auto_48px] items-center gap-x-1 [&_button]:focus-visible:-outline-offset-4">
          <button
            type="button"
            aria-label={`الأولوية: ${PRIORITY_LABEL[task.priority]}`}
            title={`الأولوية: ${PRIORITY_LABEL[task.priority]}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!canStartTaskGesture(e, window.innerWidth)) return;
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
            className="dr-press dr-press--flat col-start-1 row-start-1 flex size-11 touch-none items-stretch justify-center py-1 cursor-ns-resize @min-[504px]:row-end-3"
          >
            <span className="w-1 rounded-full" style={{ background: PRIORITY_HEX[task.priority] }} />
          </button>

          <button
            type="button"
            onClick={() => { setDeferOpen(false); onOpen(task.id); }}
            aria-haspopup="dialog"
            aria-describedby={hasActions ? metaId : undefined}
            className="dr-press col-start-2 col-end-4 row-start-1 min-h-11 min-w-0 py-1 text-start cursor-pointer [&>span]:flex-wrap @min-[504px]:col-end-3"
          >
            <InkStrikeTitle completed={task.completed} multilineCapable className="dr-phone-body text-sm leading-6 font-medium">
              {task.emoji && <FluentEmoji emoji={task.emoji} size={15} className="align-[-2px] me-1" />}
              <TaskTitle title={task.title} />
            </InkStrikeTitle>
            {!hasActions && meta}
          </button>

          {hasActions && (
            <div id={metaId} className="col-start-1 col-end-3 row-start-2 min-w-0 ps-3 pb-1 [&>span]:flex-wrap @min-[504px]:col-start-2 @min-[504px]:ps-0 @min-[504px]:pb-2">
              {meta}
            </div>
          )}
          <div className="col-start-3 col-end-5 row-start-2 flex items-center justify-end gap-1 empty:hidden @min-[504px]:col-end-4 @min-[504px]:row-end-3 @min-[504px]:row-start-1">
            {progress.total > 0 && (
              <button
                type="button"
                aria-expanded={subtasksOpen}
                aria-label={subtasksOpen ? 'إخفاء المهام الفرعية' : 'عرض المهام الفرعية'}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { haptic('tick'); onToggleSubtasks(task.id); }}
                className="dr-press flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1 px-1 text-[var(--text-muted)] transition-colors hover:text-ink"
              >
                <GlassCounter text={`${progress.done}/${progress.total}`} className="dr-phone-meta text-[11px]" />
                <ChevronDown strokeWidth={1.75} className={`h-3.5 w-3.5 transition-transform duration-150 ${subtasksOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            )}

            {showDefer && (
              <button
                type="button"
                disabled={completionHeld}
                aria-expanded={deferOpen}
                aria-label="تأجيل المهمة"
                title="تأجيل"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => { haptic('tick'); setDeferOpen((v) => !v); }}
                className={`dr-press flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center transition-colors ${
                  deferOpen ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)] hover:text-ink'
                }`}
              >
                <CalendarClock strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            {canDrag && (
              <button
                type="button"
                aria-label="جدولة المهمة"
                aria-haspopup="dialog"
                title="اسحب إلى الجدول أو اضغط مفتاح الإدخال لاختيار الموعد"
                disabled={completionHeld}
                onClick={(e) => { if (e.detail === 0) (onSchedule ?? onOpen)(task.id); }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (!canStartTaskGesture(e, window.innerWidth)) return;
                  e.preventDefault();
                  onStartGridDrag(task, e);
                }}
                className="dr-press dr-press--flat flex size-11 shrink-0 touch-none items-center justify-center text-[var(--text-muted)] cursor-grab"
              >
                <GripVertical strokeWidth={1.75} className="h-4 w-4" />
              </button>
            )}
          </div>
          <button type="button" onClick={toggleDone} className="dr-press col-start-4 row-start-1 flex size-12 items-center justify-center text-[var(--text-muted)] cursor-pointer @min-[504px]:row-end-3" aria-label={task.completed ? 'إعادة الفتح' : 'إتمام'}>
            <CompletionCheckIcon completed={task.completed} sizeClassName="h-5 w-5" />
          </button>
        </div>
        <AnimatePresence initial={false}>
          {showDefer && deferOpen && (
            <m.div
              key="defer"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={drawerTransition}
              className="overflow-hidden"
            >
              <QuickDeferRow task={task} todayIso={todayIso} tomorrowIso={tomorrowIso} onPatch={onPatch} onClose={() => setDeferOpen(false)} />
            </m.div>
          )}
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {subtasksOpen && progress.total > 0 && (
            <m.div
              key="subtasks"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={drawerTransition}
              className="overflow-hidden"
            >
              <SubtaskChecklist task={task} onPatch={onPatch} />
            </m.div>
          )}
        </AnimatePresence>
      </m.div>
    </div>
  );
};
