import React, { useEffect, useRef, useState } from 'react';
import { motion, animate, useMotionValue } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';
import type { DynamicHabitAnchor } from '../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../engines/lifeRhythmEngine';
import { localEventEmoji, pickEventEmojiWithGemini } from '../../services/gemini/eventEmoji';
import { haptic } from '../../services/hapticBridge';
import type { DashboardController } from './useDashboardController';
import { FluentEmoji } from '../FluentEmoji';

/** Ring order, clockwise from the top: fajr → night. */
const ANCHOR_KEYS = Object.keys(DYNAMIC_HABIT_ANCHOR_LABELS) as DynamicHabitAnchor[];
/** Sat → Fri, matching the requested row; ids follow JS getDay() (0 = Sunday). */
const DAY_CHIPS: Array<{ id: number; label: string }> = [
  { id: 6, label: 'س' }, { id: 0, label: 'ح' }, { id: 1, label: 'ن' }, { id: 2, label: 'ث' },
  { id: 3, label: 'ر' }, { id: 4, label: 'خ' }, { id: 5, label: 'ج' },
];
const DIAL_SIZE = 212;
const ICON_RADIUS = 80;
const ICON_BOX = 34;
const HOLD_MS = 450;
const DUR_MIN = 5;
const DUR_MAX = 180;
const DUR_STEP = 5;
const DUR_PX_PER_STEP = 12;

type SaveStatus = 'active' | 'planned';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const HabitFormModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onAddHabit, onUpdateHabit, onDeleteHabit, habitModalOpen, setHabitModalOpen, editingHabitId, habitTitle, setHabitTitle, habitStatus, habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitDaysOfWeek, setHabitDaysOfWeek, habitSkipOnFasting, setHabitSkipOnFasting,
  } = d;

  const isEditing = Boolean(editingHabitId);
  const [emoji, setEmoji] = useState('📌');
  const dialRef = useRef<HTMLDivElement>(null);
  const dialDragging = useRef(false);
  const durDrag = useRef<{ x: number; y: number; start: number } | null>(null);
  const dayPaint = useRef<{ mode: boolean; lastId: number | null } | null>(null);
  const holdTimer = useRef<number | null>(null);
  const holdFired = useRef(false);
  const holdProgress = useMotionValue(0);

  // Non-blocking emoji: instant local keyword guess, then Gemini refines after typing pauses.
  useEffect(() => {
    if (!habitModalOpen || isEditing) return;
    const text = habitTitle.trim();
    if (!text) return;
    setEmoji(localEventEmoji(text));
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      pickEventEmojiWithGemini(text, ac.signal)
        .then((g) => {
          if (g && !ac.signal.aborted) setEmoji(g);
        })
        .catch(() => undefined);
    }, 500);
    return () => {
      window.clearTimeout(timer);
      ac.abort();
    };
  }, [habitTitle, habitModalOpen, isEditing]);

  useEffect(() => () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
  }, []);

  // ---- Radial day dial -------------------------------------------------------
  const selectAnchorIndex = (idx: number) => {
    const key = ANCHOR_KEYS[idx];
    if (!key || key === habitAnchor) return;
    setHabitAnchor(key);
    haptic('tick');
  };

  const dialIndexAt = (clientX: number, clientY: number): number => {
    const el = dialRef.current;
    if (!el) return -1;
    const r = el.getBoundingClientRect();
    const deg = (Math.atan2(clientY - (r.top + r.height / 2), clientX - (r.left + r.width / 2)) * 180) / Math.PI;
    const fromTop = (((deg + 90) % 360) + 360) % 360;
    return Math.round(fromTop / 45) % ANCHOR_KEYS.length;
  };

  // ---- Center duration scrubber ---------------------------------------------
  const onDurationDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    durDrag.current = { x: e.clientX, y: e.clientY, start: habitDurationMin };
  };
  const onDurationMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = durDrag.current;
    if (!g) return;
    // Up or right = longer.
    const steps = Math.round(((g.y - e.clientY) + (e.clientX - g.x)) / DUR_PX_PER_STEP);
    const next = clamp(g.start + steps * DUR_STEP, DUR_MIN, DUR_MAX);
    if (next !== habitDurationMin) {
      setHabitDurationMin(next);
      haptic('tick');
    }
  };
  const endDurationDrag = () => {
    durDrag.current = null;
  };

  // ---- Swipe-to-paint days ---------------------------------------------------
  const dayIdAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const chip = el?.closest<HTMLElement>('[data-day]');
    return chip ? Number(chip.dataset.day) : null;
  };
  const paintDay = (id: number, mode: boolean) => {
    if (habitDaysOfWeek.includes(id) === mode) return;
    setHabitDaysOfWeek((prev) => (mode ? [...prev, id] : prev.filter((x) => x !== id)));
    haptic('tick');
  };

  // ---- Save: tap = active, hold = planned ------------------------------------
  const save = (status: SaveStatus) => {
    const clean = habitTitle.trim();
    if (!clean) return;
    const payload = {
      title: isEditing ? clean : `${emoji} ${clean}`,
      status,
      anchor: habitAnchor,
      durationMin: habitDurationMin,
      daysOfWeek: habitDaysOfWeek.length > 0 ? habitDaysOfWeek : undefined,
      skipOnFasting: habitSkipOnFasting || undefined,
    };
    if (editingHabitId && onUpdateHabit) {
      onUpdateHabit(editingHabitId, payload);
    } else if (onAddHabit) {
      onAddHabit(payload);
    }
    setHabitModalOpen(false);
  };
  // Editing keeps the saved status on tap; new habits are active on tap.
  const tapStatus: SaveStatus = isEditing ? (habitStatus as SaveStatus) : 'active';

  const clearHold = () => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    animate(holdProgress, 0, { duration: 0.15 });
  };
  const startHold = () => {
    if (!habitTitle.trim()) return;
    holdFired.current = false;
    animate(holdProgress, 1, { duration: HOLD_MS / 1000, ease: 'linear' });
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      holdFired.current = true;
      haptic('click');
      save('planned');
    }, HOLD_MS);
  };

  if (!habitModalOpen) return null;

  const selectedIdx = Math.max(0, ANCHOR_KEYS.indexOf(habitAnchor));
  const selectedLabel = DYNAMIC_HABIT_ANCHOR_LABELS[habitAnchor]?.labelAr ?? '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'تعديل العادة' : 'إضافة عادة جديدة'}
    >
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[var(--dr-aqua)]/30 glass-elevated p-4 sm:p-5 space-y-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--dr-aqua)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{isEditing ? 'تعديل العادة' : 'إضافة عادة جديدة'}</span>
          </h3>
          <button
            type="button"
            onClick={() => setHabitModalOpen(false)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* a) Top input: emoji (start) · name · crescent fasting toggle (end) */}
        <div className="relative">
          <span aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-base">
            {isEditing ? '✏️' : emoji}
          </span>
          <input
            type="text"
            value={habitTitle}
            onChange={(e) => setHabitTitle(e.target.value)}
            placeholder="مثال: مشي صباحي أو قراءة 20 صفحة"
            className="w-full rounded-xl border border-white/10 bg-black/60 ps-11 pe-11 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[var(--dr-aqua)]/50"
          />
          <button
            type="button"
            aria-pressed={habitSkipOnFasting}
            aria-label="تخطي أيام الصيام"
            title="تخطي أيام الصيام"
            onClick={() => setHabitSkipOnFasting(!habitSkipOnFasting)}
            className={`absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-sm cursor-pointer transition-colors ${
              habitSkipOnFasting
                ? 'bg-[var(--dr-aqua)]/20 ring-1 ring-[var(--dr-aqua)]/50'
                : 'opacity-50 hover:opacity-100'
            }`}
          >
            🌙
          </button>
        </div>

        {/* b) Radial day dial: ring = period, center = duration */}
        <div className="flex flex-col items-center gap-2">
          <div
            ref={dialRef}
            className="relative rounded-full border-2 border-[var(--dr-aqua)]/60 bg-black/50 select-none"
            style={{ width: DIAL_SIZE, height: DIAL_SIZE, touchAction: 'none' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dialDragging.current = true;
              selectAnchorIndex(dialIndexAt(e.clientX, e.clientY));
            }}
            onPointerMove={(e) => {
              if (!dialDragging.current) return;
              selectAnchorIndex(dialIndexAt(e.clientX, e.clientY));
            }}
            onPointerUp={() => {
              dialDragging.current = false;
            }}
            onPointerCancel={() => {
              dialDragging.current = false;
            }}
          >
            {ANCHOR_KEYS.map((key, idx) => {
              const meta = DYNAMIC_HABIT_ANCHOR_LABELS[key];
              const angle = ((idx * 45 - 90) * Math.PI) / 180;
              const cx = DIAL_SIZE / 2 + ICON_RADIUS * Math.cos(angle);
              const cy = DIAL_SIZE / 2 + ICON_RADIUS * Math.sin(angle);
              const selected = idx === selectedIdx;
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={meta.labelAr}
                  aria-pressed={selected}
                  onClick={() => selectAnchorIndex(idx)}
                  className="absolute flex items-center justify-center rounded-full cursor-pointer"
                  style={{ width: ICON_BOX, height: ICON_BOX, left: cx - ICON_BOX / 2, top: cy - ICON_BOX / 2 }}
                >
                  {selected && (
                    <motion.span
                      layoutId="habit-dial-indicator"
                      transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                      className="absolute inset-0 rounded-full border-2 border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15"
                    />
                  )}
                  <FluentEmoji emoji={meta.emoji} size={18} />
                </button>
              );
            })}

            <div
              onPointerDown={onDurationDown}
              onPointerMove={onDurationMove}
              onPointerUp={endDurationDrag}
              onPointerCancel={endDurationDrag}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full bg-[var(--dr-aqua)]/10 border border-[var(--dr-aqua)]/35 flex flex-col items-center justify-center cursor-ns-resize"
              style={{ touchAction: 'none' }}
              aria-label="المدة، اسحب للتعديل"
              role="slider"
              aria-valuemin={DUR_MIN}
              aria-valuemax={DUR_MAX}
              aria-valuenow={habitDurationMin}
            >
              <span className="font-mono-tabular text-xl font-bold text-[var(--dr-aqua)]">{habitDurationMin}د</span>
              <span className="text-[9px] text-zinc-500">اسحب</span>
            </div>
          </div>
          <p className="text-[11px] text-zinc-400">{selectedLabel}</p>
        </div>

        {/* c) Swipe-to-paint days row */}
        <div>
          <div
            className="flex items-center justify-between gap-1.5"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              const id = dayIdAt(e.clientX, e.clientY);
              if (id === null) {
                dayPaint.current = null;
                return;
              }
              const mode = !habitDaysOfWeek.includes(id);
              dayPaint.current = { mode, lastId: id };
              paintDay(id, mode);
            }}
            onPointerMove={(e) => {
              const p = dayPaint.current;
              if (!p) return;
              const id = dayIdAt(e.clientX, e.clientY);
              if (id === null || id === p.lastId) return;
              p.lastId = id;
              paintDay(id, p.mode);
            }}
            onPointerUp={() => {
              dayPaint.current = null;
            }}
            onPointerCancel={() => {
              dayPaint.current = null;
            }}
          >
            {DAY_CHIPS.map((chip) => {
              const on = habitDaysOfWeek.includes(chip.id);
              return (
                <div
                  key={chip.id}
                  data-day={chip.id}
                  className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-semibold transition-colors ${
                    on
                      ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/18 text-[var(--dr-aqua)]'
                      : 'border-white/12 bg-black/40 text-zinc-400'
                  }`}
                >
                  {chip.label}
                </div>
              );
            })}
          </div>
          <p className="mt-1.5 text-center text-[10px] text-zinc-500">بدون اختيار = يومياً · اسحب لتحديد عدة أيام</p>
        </div>

        {/* d) Save: tap = active, hold 450ms = مؤجلة */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={!habitTitle.trim()}
            onPointerDown={startHold}
            onPointerUp={clearHold}
            onPointerLeave={clearHold}
            onPointerCancel={clearHold}
            onClick={() => {
              if (holdFired.current) {
                holdFired.current = false;
                return;
              }
              clearHold();
              haptic('tick');
              save(tapStatus);
            }}
            className="relative flex-1 py-2.5 px-4 rounded-xl bg-[var(--dr-aqua)] text-black text-xs font-bold hover:bg-[var(--dr-aqua-strong)] disabled:opacity-40 cursor-pointer select-none"
            style={{ touchAction: 'none' }}
          >
            <span className="inline-flex items-center justify-center gap-2">
              {isEditing ? 'حفظ التعديل' : 'حفظ العادة'}
              {!isEditing && <span className="text-[10px] font-medium opacity-70">· مطولاً: مؤجلة</span>}
              <svg className="w-4 h-4 -rotate-90" viewBox="0 0 24 24" aria-hidden>
                <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
                <motion.circle
                  cx="12"
                  cy="12"
                  r="9"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  pathLength={holdProgress}
                />
              </svg>
            </span>
          </button>
          {isEditing && onDeleteHabit && (
            <button
              type="button"
              onClick={() => {
                onDeleteHabit(editingHabitId as string);
                setHabitModalOpen(false);
              }}
              className="py-2.5 px-3 rounded-xl border border-rose-500/35 text-xs text-rose-400 hover:bg-rose-500/10 cursor-pointer"
            >
              حذف
            </button>
          )}
          <button
            type="button"
            onClick={() => setHabitModalOpen(false)}
            className="py-2.5 px-4 rounded-xl border border-white/15 text-xs text-zinc-300 hover:bg-white/10 cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </motion.div>
    </div>
  );
};
