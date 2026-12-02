import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Clock } from 'lucide-react';
import { emojiCacheKey, getCachedEventEmoji, localEventEmoji, pickEventEmojiWithGemini } from '../../services/gemini/eventEmoji';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { formatTime24To12h } from '../../engines/prayer/formatting';
import { haptic } from '../../services/hapticBridge';
import type { TaskPriority } from '../dashboard/useDayTasks';
import { DateScrubTrack, TimeScrubTrack } from './ScrubTracks';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { DATE_PX, PRIORITY_HEX, PRIORITY_LABEL, PRIORITY_NEXT, QUICK_DATES, scrubIndex, scrubPriority } from './taskScrub';

export interface ComposerValue {
  title: string; listId: string; priority: TaskPriority; dueDate: string; dueTime: string; emoji: string;
}

export function useQuickDates(tz: string, todayIso: string): string[] {
  return useMemo(
    () => QUICK_DATES.map((c) => (c.days === null ? '' : getDateIsoInTimeZone(tz, new Date(Date.now() + c.days * 86_400_000)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tz, todayIso]
  );
}

export const TaskComposer: React.FC<{
  tz: string;
  todayIso: string;
  /** Active strip filter ('all' or a list). */
  filter: string;
  lists: string[];
  onSubmit: (v: ComposerValue) => void;
  anchors?: AnchorLike[];
}> = ({ tz, todayIso, filter, lists, onSubmit, anchors }) => {
  const dates = useQuickDates(tz, todayIso);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [open, setOpen] = useState(false);
  const [overrideList, setOverrideList] = useState<string | null>(null);
  const listId = filter === 'all' ? (overrideList && lists.includes(overrideList) ? overrideList : lists[0]) : filter;

  // Auto emoji: cache → local guess → Gemini (300ms debounce). Tap the emoji to dismiss.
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

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const t = title.trim();
    if (!t) return;
    onSubmit({ title: t, listId, priority, dueDate: dueDate || (dueTime ? todayIso : ''), dueTime, emoji });
    setTitle(''); setEmoji(''); setDueDate(''); setDueTime(''); setOpen(false);
    dismissedRef.current = ''; lastQueriedRef.current = '';
    haptic('click');
  };

  // Priority dot: tap cycles, vertical drag scrubs.
  const prio = useRef<{ y: number; start: TaskPriority; moved: boolean } | null>(null);
  const prioHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      prio.current = { y: e.clientY, start: priority, moved: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const s = prio.current;
      if (!s) return;
      const dy = e.clientY - s.y;
      if (Math.abs(dy) > 6) s.moved = true;
      const next = scrubPriority(s.start, dy);
      if (s.moved && next !== priority) { setPriority(next); haptic('tick'); }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (prio.current && !prio.current.moved) { setPriority((p) => PRIORITY_NEXT[p]); haptic('tick'); }
      prio.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    },
    onPointerCancel: () => { prio.current = null; },
  };

  // Time pill: horizontal drag scrubs quick dates, tap opens the drawer.
  const pill = useRef<{ x: number; idx: number; moved: boolean } | null>(null);
  const dateIdx = Math.max(0, dates.indexOf(dueDate));
  const pillHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      pill.current = { x: e.clientX, idx: dateIdx, moved: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const s = pill.current;
      if (!s) return;
      const dx = e.clientX - s.x;
      if (Math.abs(dx) > 8) s.moved = true;
      if (!s.moved) return;
      const next = dates[scrubIndex(s.idx, dx, QUICK_DATES.length, DATE_PX)];
      if (next !== dueDate) { setDueDate(next); if (!next) setDueTime(''); haptic('tick'); }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (pill.current && !pill.current.moved) setOpen((v) => !v);
      pill.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    },
    onPointerCancel: () => { pill.current = null; },
  };

  const dateLabel = dueDate ? (dueDate === todayIso ? 'اليوم' : QUICK_DATES[dates.indexOf(dueDate)]?.label ?? dueDate.slice(5)) : 'بدون موعد';
  const pillText = dueTime ? `${dateLabel} ${formatTime24To12h(dueTime, 'ar')}` : dateLabel;

  return (
    <form onSubmit={submit} className="space-y-1.5" dir="rtl">
      <div
        className="flex min-h-[48px] items-center gap-1 rounded-full bg-black px-1.5 transition-colors"
        style={{ border: `1px solid ${PRIORITY_HEX[priority]}55` }}
      >
        <AnimatePresence initial={false}>
          {emoji && (
            <motion.button
              key="emoji"
              type="button"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.6, opacity: 0 }}
              onClick={() => { dismissedRef.current = emojiKey; setEmoji(''); }}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center text-lg cursor-pointer"
              aria-label="إزالة الإيموجي"
            >
              {emoji}
            </motion.button>
          )}
        </AnimatePresence>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="أضف مهمة..."
          enterKeyHint="send"
          className="min-h-[44px] min-w-0 flex-1 bg-transparent px-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
        />
        {filter === 'all' && (
          <button
            type="button"
            onClick={() => { setOverrideList(lists[(lists.indexOf(listId) + 1) % lists.length]); haptic('tick'); }}
            className="min-h-[44px] max-w-[72px] shrink-0 truncate px-1.5 text-[11px] text-zinc-400 cursor-pointer"
            aria-label="تغيير القائمة"
          >
            {listId}
          </button>
        )}
        <button
          type="button"
          {...pillHandlers}
          className={`flex min-h-[44px] shrink-0 touch-none select-none items-center gap-1 rounded-full px-2.5 text-[11px] font-medium cursor-ew-resize ${open || dueDate || dueTime ? 'text-[var(--dr-aqua)]' : 'text-zinc-500'}`}
          aria-label="الموعد"
        >
          <Clock strokeWidth={1.75} className="h-3.5 w-3.5" />
          <span className="font-mono-tabular whitespace-nowrap">{pillText}</span>
        </button>
        <button
          type="button"
          {...prioHandlers}
          className="flex min-h-[44px] min-w-[40px] shrink-0 touch-none select-none items-center justify-center cursor-ns-resize"
          aria-label={`الأولوية: ${PRIORITY_LABEL[priority]}`}
        >
          <span
            className="h-3 w-3 rounded-full transition-colors"
            style={{ background: PRIORITY_HEX[priority], boxShadow: `0 0 8px ${PRIORITY_HEX[priority]}` }}
          />
        </button>
        <AnimatePresence initial={false}>
          {title.trim() && (
            <motion.button
              key="send"
              type="submit"
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.5, opacity: 0 }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--dr-aqua)] text-black cursor-pointer"
              aria-label="إضافة"
            >
              <ArrowUp strokeWidth={2.25} className="h-4 w-4" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            className="overflow-hidden"
          >
            <div className="space-y-2 rounded-2xl border border-white/[0.07] bg-black p-2">
              <DateScrubTrack dates={dates} value={dueDate} onChange={(iso) => { setDueDate(iso); if (!iso) setDueTime(''); }} />
              <TimeScrubTrack value={dueTime} onChange={setDueTime} anchors={anchors} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </form>
  );
};
