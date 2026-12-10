import React, { useRef, useState } from 'react';
import { AnimatePresence, m, useDragControls } from 'framer-motion';
import { GlassButton } from '../ui/GlassButton';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { CalendarClock, CheckCircle2, Circle, Trash2 } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayer/formatting';
import { haptic } from '../../services/hapticBridge';
import { previewFamilyBurst } from '../../engines/audio/tones';
import { newId, type DayTask, type TaskPriority } from '../dashboard/useDayTasks';
import { schedulePatch } from '../dashboard/dayTaskModel';
import { DateScrubTrack, TimeScrubTrack } from './ScrubTracks';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import type { BusySpan } from './taskScrub';
import { PRIORITY_HEX, PRIORITY_LABEL, PRIORITY_NEXT, rtlSwipeRevealSide, scrubPriority, swipeStage, type SwipeStage } from './taskScrub';

export const TaskCard: React.FC<{
  task: DayTask;
  lists: string[];
  dates: string[];
  todayIso: string;
  tomorrowIso: string;
  showList: boolean;
  onPatch: (id: string, c: Partial<DayTask>) => void;
  onRemove: (task: DayTask) => void;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
}> = ({ task, lists, dates, todayIso, tomorrowIso, showList, onPatch, onRemove, anchors, busy }) => {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<SwipeStage>('none');
  const [sub, setSub] = useState('');
  const controls = useDragControls();
  const doneSubs = task.subtasks.filter((s) => s.done).length;

  const toggleDone = () => {
    haptic('click');
    if (!task.completed) previewFamilyBurst('habit_done');
    onPatch(task.id, { completed: !task.completed });
  };

  const addSub = () => {
    const title = sub.trim();
    if (!title) return;
    onPatch(task.id, { subtasks: [...task.subtasks, { id: newId(), title, done: false }] });
    setSub('');
  };

  // Priority strip: tap cycles, vertical drag scrubs.
  const prio = useRef<{ y: number; start: TaskPriority; moved: boolean } | null>(null);

  const bg =
    stage === 'delete' ? 'bg-rose-500/25 text-rose-300'
      : stage === 'snooze' ? 'bg-sky-500/20 text-sky-300'
        : stage === 'done' ? 'bg-emerald-500/20 text-emerald-300'
          : 'bg-transparent text-transparent';

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* reveal layer */}
      <div
        dir="rtl"
        aria-hidden="true"
        className={`absolute inset-0 flex items-center gap-1.5 px-4 text-xs font-semibold transition-colors ${rtlSwipeRevealSide(stage) === 'end' ? 'justify-end' : 'justify-start'} ${bg}`}
      >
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
          const s = swipeStage(info.offset.x);
          setStage((prev) => {
            if (prev !== s) {
              if (s === 'snooze') haptic('tick');
              else if (s === 'delete') haptic('click');
            }
            return s;
          });
        }}
        onDragEnd={(_, info) => {
          const s = swipeStage(info.offset.x);
          setStage('none');
          if (s === 'done') toggleDone();
          else if (s === 'snooze') onPatch(task.id, { scheduledDate: tomorrowIso, rolledOver: undefined });
          else if (s === 'delete') onRemove(task);
        }}
        transition={{ type: 'spring', stiffness: 500, damping: 40 }}
        onPointerDown={(e) => {
          // 28px edge zone belongs to the system back gesture.
          if (e.clientX >= 28 && e.clientX <= window.innerWidth - 28) controls.start(e);
        }}
        className={`relative touch-pan-y rounded-2xl border border-white/[0.07] bg-black ${task.completed ? 'opacity-50' : ''}`}
      >
        <div className="flex items-stretch">
          {/* thin priority edge strip */}
          <GlassButton
            variant="ghost"
            size="icon"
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
              if (s.moved && next !== task.priority) { onPatch(task.id, { priority: next }); haptic('tick'); }
            }}
            onPointerUp={(e) => {
              if (prio.current && !prio.current.moved) { onPatch(task.id, { priority: PRIORITY_NEXT[task.priority] }); haptic('tick'); }
              prio.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
            }}
            onPointerCancel={() => { prio.current = null; }}
            className="shrink-0 touch-none cursor-ns-resize! items-stretch! sm:min-w-4! sm:w-4 sm:px-0!"
          >
            <span className="w-[3px] rounded-full" style={{ background: PRIORITY_HEX[task.priority] }} />
          </GlassButton>

          <GlassButton
            variant="ghost"
            onClick={() => setOpen((v) => !v)}
            className="min-h-[48px]! min-w-0 flex-1 px-1! py-1.5! text-start"
          >
            <span className="block w-full min-w-0">
              <span className={`block text-sm font-medium ${open ? '[overflow-wrap:anywhere]' : 'truncate'} ${task.completed ? 'text-zinc-400 line-through' : 'text-zinc-100'}`}>
                {task.emoji ? `${task.emoji} ` : ''}{task.title}
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-zinc-500">
                {showList && <span className="truncate rounded-full bg-white/[0.06] px-1.5">{task.listId}</span>}
                {task.scheduledDate && (
                  <span className="shrink-0 font-mono-tabular text-[var(--dr-aqua)]">
                    {task.scheduledDate === todayIso ? 'اليوم' : task.scheduledDate.slice(5)}{task.scheduledTime ? ` ${formatTime24To12h(task.scheduledTime, 'ar')}` : ''}
                  </span>
                )}
                {task.rolledOver && !task.completed && (
                  <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 text-amber-300">مُرحّلة</span>
                )}
                {task.subtasks.length > 0 && (
                  <span className="shrink-0 font-mono-tabular text-zinc-400">{doneSubs}/{task.subtasks.length}</span>
                )}
              </span>
            </span>
          </GlassButton>

          <GlassButton
            variant="ghost"
            size="icon"
            onClick={toggleDone}
            className="min-h-[48px]! min-w-[44px]! shrink-0"
            aria-label={task.completed ? 'إعادة الفتح' : 'إتمام'}
          >
            {task.completed
              ? <CheckCircle2 strokeWidth={1.75} className="h-5 w-5 text-[var(--dr-success)]" />
              : <Circle strokeWidth={1.75} className="h-5 w-5" />}
          </GlassButton>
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
              <div className="space-y-2 px-3 pb-3">
                {task.subtasks.map((s) => (
                  <div key={s.id} className="flex items-center gap-1">
                    <GlassButton
                      variant="ghost"
                      size="icon"
                      onClick={() => onPatch(task.id, { subtasks: task.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })}
                      aria-label={s.done ? `إعادة فتح ${s.title}` : `إتمام ${s.title}`}
                    >
                      {s.done
                        ? <CheckCircle2 strokeWidth={1.75} className="h-4 w-4 text-[var(--dr-success)]" />
                        : <Circle strokeWidth={1.75} className="h-4 w-4" />}
                    </GlassButton>
                    <span className={`min-w-0 flex-1 truncate text-xs ${s.done ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}>{s.title}</span>
                    <GlassButton
                      variant="danger"
                      size="icon"
                      onClick={() => onPatch(task.id, { subtasks: task.subtasks.filter((x) => x.id !== s.id) })}
                      aria-label="حذف"
                    >
                      <Trash2 strokeWidth={1.75} className="h-3.5 w-3.5" />
                    </GlassButton>
                  </div>
                ))}
                <input
                  type="text"
                  value={sub}
                  onChange={(e) => setSub(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } }}
                  placeholder="مهمة فرعية... (Enter)"
                  className="min-h-[44px] w-full rounded-full border border-white/[0.07] bg-black px-4 text-xs text-white placeholder:text-zinc-600 focus:border-[var(--dr-aqua)] focus:outline-none"
                />
                <DateScrubTrack
                  dates={dates}
                  value={task.scheduledDate ?? ''}
                  onChange={(iso) => onPatch(task.id, schedulePatch(iso, iso ? task.scheduledTime : undefined))}
                />
                <TimeScrubTrack
                  anchors={anchors}
                  busy={!task.scheduledDate || task.scheduledDate === todayIso ? busy?.filter((b) => b.id !== task.id) : undefined}
                  value={task.scheduledTime ?? ''}
                  onChange={(t) => onPatch(task.id, schedulePatch(task.scheduledDate ?? (t ? todayIso : undefined), t))}
                />
                <GlassButton
                  variant="pill"
                  size="sm"
                  onClick={() => { onPatch(task.id, { listId: lists[(lists.indexOf(task.listId) + 1) % lists.length] }); haptic('tick'); }}
                  className="min-h-[44px]! rounded-full!"
                >
                  القائمة: <span className="text-[var(--dr-aqua)]">{task.listId}</span>
                </GlassButton>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </m.div>
      </MotionMaxScope>
    </div>
  );
};
