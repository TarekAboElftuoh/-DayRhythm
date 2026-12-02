import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from 'framer-motion';
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Repeat, Sparkles, X } from 'lucide-react';
import type { AppLanguage, DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h, formatMinutes24h, formatTime24To12h } from '../../engines/prayerEngine';
import {
  checkSmartScheduleConflict,
  formatDurationAr,
  type DayTimelineModel,
  type DayTimelinePlacedItem,
} from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { SPRING_SNAPPY, toOccupiedScheduleBlocks } from './types';
import { SCRUB_SPRING as SHEET_SPRING } from '../ui/scrub/tokens';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';

const DAY_MIN = 1440;
const MAX_START = 1435; // last 5-min slot of the day
const STEP = 5; // minutes per snapped step (start time and duration)
const PX_PER_MIN = 3; // scrubber ruler scale
const DUR_MIN = 5;
const DUR_MAX = 480;
const DUR_PX_PER_STEP = 14; // drag distance per 5-minute step in the duration bar
const SCRUB_SPRING = { type: 'spring' as const, stiffness: 420, damping: 42, mass: 0.8 };
const HOURS = Array.from({ length: 24 }, (_, h) => h);

const snapStart = (m: number) => Math.max(0, Math.min(MAX_START, Math.round(m / STEP) * STEP));
const snapDur = (m: number) => Math.max(DUR_MIN, Math.min(DUR_MAX, Math.round(m / STEP) * STEP));

interface Span {
  s: number;
  e: number;
}

/** Splits [start, start + duration) into one or two in-day spans (midnight wrap). */
function toSpans(startMin: number, durationMin: number): Span[] {
  const s = ((Math.round(startMin) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const e = s + Math.max(0, durationMin);
  return e <= DAY_MIN ? [{ s, e }] : [{ s, e: DAY_MIN }, { s: 0, e: e - DAY_MIN }];
}

/**
 * Horizontal start-time scrubber. The needle is fixed at the centre; the ruler moves under it.
 * Busy events paint amber, locked blocks (prayers, sleep) paint red, so the user can scrub out of a conflict.
 */
const TimeScrubber: React.FC<{
  startMin: number;
  language: AppLanguage;
  conflict: boolean;
  busy: Span[];
  locked: Span[];
  onChange: (min: number) => void;
}> = ({ startMin, language, conflict, busy, locked, onChange }) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const vwRef = useRef(320);
  const [vw, setVw] = useState(320);
  const x = useMotionValue(0);
  const draggingRef = useRef(false);
  const liveRef = useRef(startMin);
  const onChangeRef = useRef(onChange);

  // Minute m sits at screen x = vw/2 - m * PX_PER_MIN.
  const toX = (min: number) => vwRef.current / 2 - min * PX_PER_MIN;
  const minuteAtCentre = () => snapStart((vwRef.current / 2 - x.get()) / PX_PER_MIN);

  useEffect(() => {
    liveRef.current = startMin;
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      vwRef.current = el.clientWidth;
      setVw(el.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Follow external changes (suggestion, reopen) without fighting an active drag.
  useEffect(() => {
    if (draggingRef.current) return;
    const ctrl = animate(x, toX(startMin), SCRUB_SPRING);
    return () => ctrl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startMin, vw]);

  // Dedupe by value: a tick fires only when the snapped minute actually changes.
  const commit = (next: number) => {
    if (next === liveRef.current) return;
    liveRef.current = next;
    onChangeRef.current(next);
    haptic('tick');
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    commit(snapStart(liveRef.current + (e.key === 'ArrowRight' ? STEP : -STEP)));
  };

  return (
    <div
      ref={viewportRef}
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label="وقت البداية"
      aria-valuemin={0}
      aria-valuemax={MAX_START}
      aria-valuenow={startMin}
      aria-valuetext={formatMinutes12h(startMin, language)}
      onKeyDown={onKeyDown}
      className={`relative h-14 overflow-hidden rounded-xl border bg-black select-none touch-pan-y cursor-grab active:cursor-grabbing focus:outline-none focus-visible:border-[var(--dr-aqua)] ${
        conflict ? 'border-amber-400/60' : 'border-white/[0.07]'
      }`}
    >
      <motion.div
        style={{ x, width: DAY_MIN * PX_PER_MIN }}
        drag="x"
        dragMomentum={false}
        dragElastic={0.06}
        dragConstraints={{ left: toX(MAX_START), right: toX(0) }}
        onDragStart={() => {
          draggingRef.current = true;
        }}
        onDrag={() => commit(minuteAtCentre())}
        onDragEnd={() => {
          draggingRef.current = false;
          const snapped = minuteAtCentre();
          animate(x, toX(snapped), SCRUB_SPRING);
          commit(snapped);
        }}
        className="absolute inset-y-0 left-0 h-full touch-pan-y"
      >
        {locked.map((sp, i) => (
          <div
            key={`lk-${i}`}
            className="absolute top-0 bottom-0 border-x border-red-400/50 bg-red-500/25"
            style={{ left: sp.s * PX_PER_MIN, width: Math.max(1, (sp.e - sp.s) * PX_PER_MIN) }}
          />
        ))}
        {busy.map((sp, i) => (
          <div
            key={`bz-${i}`}
            className="absolute top-0 bottom-0 border-x border-amber-400/50 bg-amber-400/20"
            style={{ left: sp.s * PX_PER_MIN, width: Math.max(1, (sp.e - sp.s) * PX_PER_MIN) }}
          />
        ))}
        {/* minor ticks every STEP minutes */}
        <div
          className="absolute inset-x-0 bottom-0 h-3"
          style={{
            backgroundImage: 'linear-gradient(to right, rgba(255,255,255,0.28) 1px, transparent 1px)',
            backgroundSize: `${STEP * PX_PER_MIN}px 100%`,
          }}
        />
        {HOURS.map((h) => (
          <div key={h} className="absolute top-0 bottom-0" style={{ left: h * 60 * PX_PER_MIN }}>
            <div className="absolute top-0 bottom-0 w-px bg-white/45" />
            <span className="absolute top-1 left-1 whitespace-nowrap text-xs font-mono-tabular text-zinc-400">
              {formatTime24To12h(`${String(h).padStart(2, '0')}:00`, 'ar')}
            </span>
          </div>
        ))}
      </motion.div>

      {/* fixed centre needle: amber while the selected start sits in a conflict */}
      <div
        className={`pointer-events-none absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors duration-100 ${
          conflict
            ? 'bg-amber-400'
            : 'bg-[var(--dr-aqua)]'
        }`}
      />
    </div>
  );
};

/**
 * Elastic duration pill: drag horizontally to stretch or shrink in 5-minute steps (min 5).
 * The fill grows with a spring; the live end time sits on the right.
 */
const DurationBar: React.FC<{
  value: number;
  startMin: number;
  language: AppLanguage;
  onChange: (min: number) => void;
}> = ({ value, startMin, language, onChange }) => {
  const dragRef = useRef<{ x0: number; v0: number } | null>(null);

  const setDuration = (next: number) => {
    if (next === value) return;
    onChange(next);
    haptic('tick');
  };

  // sqrt keeps short durations visibly filled while the full 8h still reaches the end.
  const fillPct = Math.sqrt(value / DUR_MAX) * 100;

  return (
    <div
      dir="ltr"
      role="slider"
      tabIndex={0}
      aria-label="المدة"
      aria-valuemin={DUR_MIN}
      aria-valuemax={DUR_MAX}
      aria-valuenow={value}
      aria-valuetext={formatDurationAr(value)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { x0: e.clientX, v0: value };
      }}
      onPointerMove={(e) => {
        const s = dragRef.current;
        if (!s) return;
        const steps = Math.round((e.clientX - s.x0) / DUR_PX_PER_STEP);
        setDuration(snapDur(s.v0 + steps * STEP));
      }}
      onPointerUp={(e) => {
        dragRef.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        setDuration(snapDur(value + (e.key === 'ArrowRight' ? STEP : -STEP)));
      }}
      className="relative flex h-12 touch-none select-none cursor-ew-resize items-center overflow-hidden rounded-xl border border-white/[0.07] bg-black focus:outline-none focus-visible:border-[var(--dr-aqua)]"
    >
      <motion.div
        className="absolute inset-y-0 left-0 bg-[var(--dr-aqua)]/20"
        initial={false}
        animate={{ width: `${fillPct}%` }}
        transition={SPRING_SNAPPY}
      >
        <div className="absolute inset-y-0 right-0 w-0.5 bg-[var(--dr-aqua)]" />
      </motion.div>
      <span className="relative z-10 flex-1 text-center font-mono-tabular text-sm font-bold text-[var(--dr-aqua)]">
        {formatDurationAr(value)}
      </span>
      <span className="relative z-10 pe-3 font-mono-tabular text-xs text-zinc-400">
        → {formatMinutes12h((startMin + value) % DAY_MIN, language)}
      </span>
    </div>
  );
};

export const BlockEditorSheet: React.FC<{
  item: DayTimelinePlacedItem | null;
  model: DayTimelineModel;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  todayIso: string;
  language: AppLanguage;
  isSaving: boolean;
  onClose: () => void;
  onSave: (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; scope: 'today' | 'permanent' }
  ) => Promise<void>;
  onToggleComplete?: (item: DayTimelinePlacedItem) => void;
}> = ({ item, model, prayers, plan, profile, todayIso, language, isSaving, onClose, onSave, onToggleComplete }) => {
  const [startMin, setStartMin] = useState(0);
  const [durationMin, setDurationMin] = useState(30);
  // Close only when the press began on the backdrop, so a drag that ends outside the panel keeps edits.
  const pressOnBackdropRef = useRef(false);

  useEffect(() => {
    if (!item) return;
    setStartMin(((Math.round(item.startMin) % DAY_MIN) + DAY_MIN) % DAY_MIN);
    setDurationMin(Math.max(DUR_MIN, Math.min(DUR_MAX, Math.round(item.durationMin))));
  }, [item]);

  const time24 = formatMinutes24h(startMin);

  const occupiedBlocks = useMemo(
    () => (item ? toOccupiedScheduleBlocks(model.placedBlocks, item.id) : []),
    [item, model.placedBlocks]
  );

  const busySpans = useMemo(
    () => occupiedBlocks.flatMap((b) => toSpans(b.startMin, b.durationMin)),
    [occupiedBlocks]
  );

  const lockedSpans = useMemo(
    () => (item ? model.lockedBlocks.filter(isBlockingAnchor).flatMap((b) => toSpans(b.startMin, b.durationMin)) : []),
    [item, model.lockedBlocks]
  );

  const conflict = useMemo(() => {
    if (!item) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    return checkSmartScheduleConflict({
      time24, durationMinutes: durationMin, dateIso: todayIso,
      prayers, plan, profile, occupiedBlocks,
    });
  }, [item, time24, durationMin, todayIso, prayers, plan, profile, occupiedBlocks]);

  const applySuggestedTime = () => {
    const m = conflict.suggestedTime24?.match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return;
    haptic('click');
    setStartMin(Number(m[1]) * 60 + Number(m[2]));
  };

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-0 sm:p-4"
          onPointerDown={(e) => {
            pressOnBackdropRef.current = e.target === e.currentTarget;
          }}
          onClick={() => {
            if (pressOnBackdropRef.current && !isSaving) onClose();
          }}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-labelledby="block-editor-sheet-title" dir="rtl"
            initial={{ y: 40, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 32, opacity: 0, scale: 0.98 }}
            transition={SHEET_SPRING} onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/[0.07] bg-black p-4 sm:p-5 space-y-4"
          >
            <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg shrink-0" aria-hidden="true">{item.emoji}</span>
                <div className="min-w-0">
                  <h3 id="block-editor-sheet-title" className="text-sm font-bold text-white truncate">{item.title}</h3>
                  <div className="font-mono-tabular text-xs text-[var(--dr-aqua)]">
                    {formatMinutes12h(startMin, language)} – {formatMinutes12h(startMin + durationMin, language)} · {formatDurationAr(durationMin)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onToggleComplete && (
                  <button
                    type="button" onClick={() => { onToggleComplete(item); onClose(); }}
                    className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1 cursor-pointer ${
                      item.completed ? 'border-[#4ADE80]/40 bg-[#4ADE80]/15 text-[var(--dr-success)]' : 'border-white/[0.07] text-zinc-300 hover:border-[var(--dr-aqua)]/40'
                    }`}
                  >
                    <CheckCircle2 strokeWidth={1.75} className="w-4 h-4" />
                    <span>{item.completed ? 'مكتمل' : 'إتمام'}</span>
                  </button>
                )}
                <button type="button" onClick={onClose} disabled={isSaving} aria-label="إغلاق" className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white cursor-pointer">
                  <X strokeWidth={1.75} className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                <Clock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <span>وقت البداية</span>
              </div>
              <TimeScrubber
                startMin={startMin}
                language={language}
                conflict={conflict.hasConflict}
                busy={busySpans}
                locked={lockedSpans}
                onChange={setStartMin}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-300">المدة</div>
              <DurationBar value={durationMin} startMin={startMin} language={language} onChange={setDurationMin} />
            </div>

            {/* Fixed-height slot above the save action: conflict note + magnetic pill, or a free-slot hint. Never resizes the sheet. */}
            <div className="flex h-11 items-center gap-2" aria-live="polite">
              {conflict.hasConflict ? (
                <>
                  <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-amber-200">
                    <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <span className="truncate" title={conflict.warnings.join(' · ')}>
                      {conflict.warnings[0] ?? 'تعارض في الوقت'}
                    </span>
                  </div>
                  {conflict.suggestedTime24 && (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={applySuggestedTime}
                      className="shrink-0 inline-flex items-center gap-1 rounded-full border border-[#7FFFD4]/50 bg-[#7FFFD4]/15 px-3 py-1.5 text-xs font-bold text-[var(--dr-aqua)] cursor-pointer"
                    >
                      <Sparkles strokeWidth={1.75} className="w-4 h-4" />
                      <span>تطبيق المقترح ({formatTime24To12h(conflict.suggestedTime24, language)})</span>
                    </motion.button>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-[#7FFFD4]/70">
                  <CheckCircle2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                  <span>الوقت فاضي</span>
                </div>
              )}
            </div>

            {item.kind === 'habit' && item.habit ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button" disabled={isSaving} onClick={() => void onSave(item, { startMin, durationMin, scope: 'today' })}
                  className="min-h-[46px] rounded-xl bg-[var(--dr-aqua)] text-black text-xs sm:text-sm font-bold hover:bg-[var(--dr-aqua-strong)] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CalendarClock strokeWidth={1.75} className="w-4 h-4" />
                  <span>{isSaving ? 'جارٍ الحفظ...' : 'تطبيق لليوم فقط'}</span>
                </button>
                <button
                  type="button" disabled={isSaving} onClick={() => void onSave(item, { startMin, durationMin, scope: 'permanent' })}
                  className="min-h-[46px] rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] text-xs sm:text-sm font-bold hover:bg-[var(--dr-aqua)]/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Repeat strokeWidth={1.75} className="w-4 h-4" />
                  <span>تعديل دائم</span>
                </button>
              </div>
            ) : (
              <button
                type="button" disabled={isSaving} onClick={() => void onSave(item, { startMin, durationMin, scope: 'today' })}
                className="w-full min-h-[46px] rounded-xl bg-[var(--dr-aqua)] text-black text-xs sm:text-sm font-bold hover:bg-[var(--dr-aqua-strong)] cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'جارٍ الحفظ...' : 'حفظ ومزامنة'}
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
