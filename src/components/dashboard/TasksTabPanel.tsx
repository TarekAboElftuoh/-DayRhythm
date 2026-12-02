import React, { useEffect, useMemo, useRef, useState } from 'react';
import { emojiCacheKey, getCachedEventEmoji, localEventEmoji, pickEventEmojiWithGemini } from '../../services/gemini/eventEmoji';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarClock, CheckCircle2, ChevronDown, Circle, Clock, CheckSquare, Plus, Trash2 } from 'lucide-react';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { EmptyState } from '../ui/EmptyState';
import type { DashboardController } from './useDashboardController';
import { newId, sortTasks, useDayTasks, type DayTask, type TaskPriority } from './useDayTasks';

const PRIORITY_DOT: Record<TaskPriority, string> = {
  high: 'bg-rose-500',
  medium: 'bg-amber-400',
  low: 'bg-zinc-500',
};
const PRIORITY_NEXT: Record<TaskPriority, TaskPriority> = { high: 'medium', medium: 'low', low: 'high' };
const PRIORITY_LABEL: Record<TaskPriority, string> = { high: 'عالية', medium: 'متوسطة', low: 'عادية' };
const SWIPE = 70;

const DATE_CHIPS: Array<{ label: string; days: number | null }> = [
  { label: 'بدون وقت', days: null },
  { label: 'اليوم', days: 0 },
  { label: 'بكرة', days: 1 },
  { label: 'بعد بكرة', days: 2 },
  { label: 'الأسبوع الجاي', days: 7 },
];
const PERIODS: Array<{ label: string; hours: number[] }> = [
  { label: 'صباحاً', hours: [6, 7, 8, 9, 10, 11] },
  { label: 'ظهراً', hours: [12, 13, 14] },
  { label: 'عصراً', hours: [15, 16, 17] },
  { label: 'مساءً', hours: [18, 19, 20] },
  { label: 'ليلاً', hours: [21, 22, 23, 0, 1] },
];
const MINUTES = [0, 15, 30, 45];
const pad2 = (n: number) => String(n).padStart(2, '0');
const hour12 = (h: number) => (h % 12 === 0 ? 12 : h % 12);

const chipCls = (active: boolean) =>
  `min-h-[32px] px-2.5 rounded-full border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
    active
      ? 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
      : 'border-white/[0.08] bg-black text-zinc-400 hover:text-white'
  }`;

const TaskCard: React.FC<{
  task: DayTask;
  todayIso: string;
  tomorrowIso: string;
  onPatch: (id: string, c: Partial<DayTask>) => void;
  onRemove: (id: string) => void;
}> = ({ task, todayIso, tomorrowIso, onPatch, onRemove }) => {
  const [open, setOpen] = useState(false);
  const [actions, setActions] = useState(false);
  const [sub, setSub] = useState('');
  const doneSubs = task.subtasks.filter((s) => s.done).length;

  const addSub = () => {
    const title = sub.trim();
    if (!title) return;
    onPatch(task.id, { subtasks: [...task.subtasks, { id: newId(), title, done: false }] });
    setSub('');
  };

  return (
    <div className="relative">
      <AnimatePresence initial={false}>
        {actions && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-y-0 left-0 flex items-center gap-1.5 px-2"
          >
            <button
              type="button"
              onClick={() => { onPatch(task.id, { dueDate: tomorrowIso, rolledOver: undefined }); setActions(false); }}
              className="min-h-[40px] px-2.5 rounded-xl border border-white/[0.1] bg-black text-xs text-zinc-200 flex items-center gap-1 cursor-pointer"
            >
              <CalendarClock strokeWidth={1.75} className="w-4 h-4" />
              <span>بكرة</span>
            </button>
            <button
              type="button"
              onClick={() => onRemove(task.id)}
              className="min-h-[40px] px-2.5 rounded-xl border border-rose-400/30 bg-rose-500/10 text-xs text-rose-300 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 strokeWidth={1.75} className="w-4 h-4" />
              <span>حذف</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.35}
        onDragEnd={(_, info) => {
          if (info.offset.x > SWIPE) { setActions(false); onPatch(task.id, { completed: !task.completed }); }
          else if (info.offset.x < -SWIPE) setActions((v) => !v);
        }}
        animate={{ x: actions ? 150 : 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 40 }}
        className={`relative rounded-xl border border-white/[0.07] bg-black touch-pan-y ${task.completed ? 'opacity-50' : ''}`}
      >
        <div className="flex items-center gap-1 px-1">
          <button
            type="button"
            onClick={() => onPatch(task.id, { completed: !task.completed })}
            className="min-h-[44px] min-w-[40px] flex items-center justify-center text-zinc-500 hover:text-[var(--dr-success)] cursor-pointer shrink-0"
            aria-label={task.completed ? 'إعادة الفتح' : 'إتمام'}
          >
            {task.completed
              ? <CheckCircle2 strokeWidth={1.75} className="w-5 h-5 text-[var(--dr-success)]" />
              : <Circle strokeWidth={1.75} className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => { setActions(false); setOpen((v) => !v); }}
            className="flex-1 min-w-0 min-h-[44px] text-start cursor-pointer"
          >
            <div className={`text-sm font-medium truncate ${task.completed ? 'line-through text-zinc-400' : 'text-zinc-100'}`}>
              {task.emoji ? `${task.emoji} ` : ''}{task.title}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-zinc-500 mt-0.5 min-w-0">
              <span className="truncate">{task.listId}</span>
              {task.dueDate && (
                <span className="font-mono-tabular text-[var(--dr-aqua)] shrink-0">
                  {task.dueDate === todayIso ? 'اليوم' : task.dueDate.slice(5)}{task.dueTime ? ` ${task.dueTime}` : ''}
                </span>
              )}
              {task.rolledOver && !task.completed && (
                <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 text-amber-300 shrink-0">مُرحّلة</span>
              )}
            </div>
          </button>
          {task.subtasks.length > 0 && (
            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-xs font-mono-tabular text-zinc-300 shrink-0">
              {doneSubs}/{task.subtasks.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => onPatch(task.id, { priority: PRIORITY_NEXT[task.priority] })}
            className="min-h-[44px] min-w-[36px] flex items-center justify-center cursor-pointer shrink-0"
            aria-label={`الأولوية: ${PRIORITY_LABEL[task.priority]}`}
          >
            <span className={`w-2.5 h-2.5 rounded-full ${PRIORITY_DOT[task.priority]}`} />
          </button>
          <ChevronDown strokeWidth={1.75} className={`w-4 h-4 text-zinc-600 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="overflow-hidden"
            >
              <div className="px-3 pb-3 space-y-1.5">
                {task.subtasks.map((s) => (
                  <div key={s.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onPatch(task.id, { subtasks: task.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })}
                      className="min-h-[36px] min-w-[32px] flex items-center justify-center text-zinc-500 cursor-pointer"
                    >
                      {s.done
                        ? <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)]" />
                        : <Circle strokeWidth={1.75} className="w-4 h-4" />}
                    </button>
                    <span className={`flex-1 min-w-0 text-xs truncate ${s.done ? 'line-through text-zinc-500' : 'text-zinc-200'}`}>{s.title}</span>
                    <button
                      type="button"
                      onClick={() => onPatch(task.id, { subtasks: task.subtasks.filter((x) => x.id !== s.id) })}
                      className="min-h-[36px] min-w-[32px] flex items-center justify-center text-zinc-600 hover:text-rose-400 cursor-pointer"
                      aria-label="حذف"
                    >
                      <Trash2 strokeWidth={1.75} className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <input
                  type="text"
                  value={sub}
                  onChange={(e) => setSub(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } }}
                  placeholder="مهمة فرعية... (Enter)"
                  className="w-full min-h-[38px] rounded-xl border border-white/[0.08] bg-black px-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-[var(--dr-aqua)]"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};

export const TasksTabPanel: React.FC<{ d: DashboardController }> = ({ d }) => {
  const { activeTimeZone, todayCairoIso } = d;
  const { tasks, lists, upsert, patch, remove, addList } = useDayTasks(todayCairoIso);

  const [title, setTitle] = useState('');
  const [listId, setListId] = useState(lists[0]);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [showDate, setShowDate] = useState(false);
  const [filter, setFilter] = useState<string>('all');
  const [newList, setNewList] = useState<string | null>(null);

  const tomorrowIso = useMemo(
    () => getDateIsoInTimeZone(activeTimeZone, new Date(Date.now() + 86_400_000)),
    [activeTimeZone, todayCairoIso]
  );
  const chipDates = useMemo(
    () => DATE_CHIPS.map((c) => (c.days === null ? '' : getDateIsoInTimeZone(activeTimeZone, new Date(Date.now() + c.days * 86_400_000)))),
    [activeTimeZone, todayCairoIso]
  );

  // Auto emoji for the quick-add title: cache → local guess → Gemini. Spaces never re-trigger.
  const [emoji, setEmoji] = useState('');
  const dismissedRef = useRef('');
  const lastQueriedRef = useRef('');
  const emojiKey = emojiCacheKey(title);
  useEffect(() => {
    if (!emojiKey || emojiKey === dismissedRef.current) {
      if (!emojiKey) { setEmoji(''); dismissedRef.current = ''; }
      lastQueriedRef.current = '';
      return undefined;
    }
    if (emojiKey === lastQueriedRef.current) return undefined;
    lastQueriedRef.current = emojiKey;
    const cached = getCachedEventEmoji(emojiKey);
    if (cached) { setEmoji(cached); return undefined; }
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      setEmoji(localEventEmoji(emojiKey));
      pickEventEmojiWithGemini(emojiKey, ac.signal)
        .then((g) => { if (g && !ac.signal.aborted) setEmoji(g); })
        .catch(() => undefined);
    }, 300);
    return () => { window.clearTimeout(timer); ac.abort(); lastQueriedRef.current = ''; };
  }, [emojiKey]);

  const timeH = dueTime ? Number(dueTime.slice(0, 2)) : null;
  const timeM = dueTime ? Number(dueTime.slice(3, 5)) : 0;
  const activePeriod = timeH === null ? -1 : PERIODS.findIndex((p) => p.hours.includes(timeH));
  const [period, setPeriod] = useState(0);
  const shownPeriod = activePeriod >= 0 ? activePeriod : period;
  const pickHour = (h: number) => setDueTime(`${pad2(h)}:${pad2(timeM)}`);
  const pickMinute = (m: number) => setDueTime(`${pad2(timeH ?? PERIODS[shownPeriod].hours[0])}:${pad2(m)}`);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    const due = dueDate || (dueTime ? todayCairoIso : '');
    upsert({
      id: newId(),
      title: t,
      completed: false,
      listId: lists.includes(listId) ? listId : lists[0],
      priority,
      dueDate: due || undefined,
      dueTime: dueTime || undefined,
      emoji: emoji || undefined,
      subtasks: [],
      createdAt: Date.now(),
    });
    setTitle('');
    setEmoji('');
    dismissedRef.current = '';
    lastQueriedRef.current = '';
    setDueDate('');
    setDueTime('');
    setShowDate(false);
  };

  const commitList = () => {
    const n = (newList ?? '').trim();
    if (n) { addList(n); setListId(n); setFilter(n); }
    setNewList(null);
  };

  const visible = useMemo(
    () => sortTasks(filter === 'all' ? tasks : tasks.filter((t) => t.listId === filter)),
    [tasks, filter]
  );

  return (
    <div className="space-y-2.5" dir="rtl">
      <form onSubmit={submit} className="space-y-2">
        <div className="flex items-center gap-2">
          {emoji && (
            <button
              type="button"
              onClick={() => { dismissedRef.current = emojiKey; setEmoji(''); }}
              className="min-h-[42px] min-w-[42px] rounded-xl border border-white/[0.1] bg-black text-lg cursor-pointer shrink-0"
              aria-label="إزالة الإيموجي"
            >
              {emoji}
            </button>
          )}
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="أضف مهمة... (Enter)"
            className="flex-1 min-w-0 min-h-[42px] rounded-xl border border-white/[0.1] bg-black px-3.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--dr-aqua)]"
          />
          <button
            type="submit"
            disabled={!title.trim()}
            className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--dr-aqua)] text-black flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
            aria-label="إضافة"
          >
            <Plus strokeWidth={2} className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <select
            value={listId}
            onChange={(e) => setListId(e.target.value)}
            className="min-h-[32px] rounded-full border border-white/[0.08] bg-black px-2.5 text-xs text-zinc-300 focus:outline-none cursor-pointer"
            aria-label="القائمة"
          >
            {lists.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <button
            type="button"
            onClick={() => setPriority((p) => PRIORITY_NEXT[p])}
            className={`${chipCls(false)} flex items-center gap-1.5`}
            aria-label="الأولوية"
          >
            <span className={`w-2.5 h-2.5 rounded-full ${PRIORITY_DOT[priority]}`} />
            <span>{PRIORITY_LABEL[priority]}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDate((v) => !v)}
            className={`${chipCls(showDate || !!dueDate || !!dueTime)} flex items-center gap-1`}
          >
            <Clock strokeWidth={1.75} className="w-3.5 h-3.5" />
            <span className="font-mono-tabular">{dueTime || (dueDate ? (dueDate === todayCairoIso ? 'اليوم' : dueDate.slice(5)) : 'موعد')}</span>
          </button>
        </div>
        {showDate && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {DATE_CHIPS.map((c, i) => {
                const iso = chipDates[i];
                const active = c.days === null ? !dueDate && !dueTime : dueDate === iso;
                return (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => { setDueDate(iso); if (c.days === null) setDueTime(''); }}
                    className={chipCls(active)}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {PERIODS.map((p, i) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => { setPeriod(i); pickHour(p.hours.includes(timeH ?? -1) ? (timeH as number) : p.hours[0]); }}
                  className={chipCls(shownPeriod === i && timeH !== null)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {PERIODS[shownPeriod].hours.map((h) => (
                <button key={h} type="button" onClick={() => pickHour(h)} className={`${chipCls(timeH === h)} font-mono-tabular`}>
                  {hour12(h)}
                </button>
              ))}
              <span className="w-px h-4 bg-white/[0.1] shrink-0" />
              {MINUTES.map((m) => (
                <button key={m} type="button" onClick={() => pickMinute(m)} className={`${chipCls(timeH !== null && timeM === m)} font-mono-tabular`}>
                  :{pad2(m)}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button type="button" onClick={() => setFilter('all')} className={chipCls(filter === 'all')}>الكل</button>
        {lists.map((l) => (
          <button key={l} type="button" onClick={() => setFilter(l)} className={chipCls(filter === l)}>{l}</button>
        ))}
        {newList === null ? (
          <button type="button" onClick={() => setNewList('')} className={chipCls(false)} aria-label="قائمة جديدة">+</button>
        ) : (
          <input
            autoFocus
            value={newList}
            onChange={(e) => setNewList(e.target.value)}
            onBlur={commitList}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitList(); } else if (e.key === 'Escape') setNewList(null); }}
            placeholder="اسم القائمة"
            className="min-h-[32px] w-28 rounded-full border border-[var(--dr-aqua)]/50 bg-black px-3 text-xs text-white focus:outline-none"
          />
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={CheckSquare} title="لا توجد مهام حالياً." />
      ) : (
        <div className="space-y-1.5 max-h-[320px] overflow-y-auto overflow-x-hidden">
          {visible.map((t) => (
            <TaskCard
              key={t.id}
              task={t}
              todayIso={todayCairoIso}
              tomorrowIso={tomorrowIso}
              onPatch={patch}
              onRemove={remove}
            />
          ))}
        </div>
      )}
    </div>
  );
};
