import React, { useEffect, useRef, useState } from 'react';
import { motion, animate, useMotionValue } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';
import { emojiCacheKey, getCachedEventEmoji, localEventEmoji, pickEventEmojiWithGemini } from '../../services/gemini/eventEmoji';
import { haptic } from '../../services/hapticBridge';
import type { HabitCadence } from '../../types/dayrhythm';
import type { DashboardController } from './useDashboardController';
import { HabitRadialDial } from './habitForm/HabitRadialDial';
import { HabitDayChips } from './habitForm/HabitDayChips';

const HOLD_MS = 450;

type SaveStatus = 'active' | 'planned';

export const HabitFormModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onAddHabit, onUpdateHabit, onDeleteHabit, habitModalOpen, setHabitModalOpen, editingHabitId, habitTitle, setHabitTitle, habitStatus, habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitDaysOfWeek, setHabitDaysOfWeek, habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso, habitFixedTime24, setHabitFixedTime24, habitConflict,
  } = d;
  const usesWeekdays = habitCadence === 'weekly' || habitCadence === 'biweekly';
  const CADENCES: Array<{ id: HabitCadence; label: string }> = [
    { id: 'daily', label: 'يومي' },
    { id: 'weekly', label: 'أسبوعي' },
    { id: 'biweekly', label: 'كل أسبوعين' },
    { id: 'monthly', label: 'شهري' },
  ];

  const isEditing = Boolean(editingHabitId);
  const [emoji, setEmoji] = useState('📌');
  const holdTimer = useRef<number | null>(null);
  const holdFired = useRef(false);
  const holdProgress = useMotionValue(0);

  // Non-blocking emoji: instant local keyword guess, then Gemini refines after typing pauses.
  const emojiKey = emojiCacheKey(habitTitle);
  const lastQueriedRef = useRef('');
  useEffect(() => {
    if (!habitModalOpen || isEditing || !emojiKey) {
      lastQueriedRef.current = '';
      return;
    }
    if (emojiKey === lastQueriedRef.current) return;
    lastQueriedRef.current = emojiKey;
    const cached = getCachedEventEmoji(emojiKey);
    if (cached) {
      setEmoji(cached);
      return;
    }
    const ac = new AbortController();
    const timer = window.setTimeout(() => {
      // Local guess only when Gemini is about to be asked; Gemini's pick is never overwritten per keystroke.
      setEmoji(localEventEmoji(emojiKey));
      pickEventEmojiWithGemini(emojiKey, ac.signal)
        .then((g) => {
          if (g && !ac.signal.aborted) setEmoji(g);
        })
        .catch(() => undefined);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      ac.abort();
      lastQueriedRef.current = '';
    };
  }, [emojiKey, habitModalOpen, isEditing]);

  useEffect(() => () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
  }, []);

  // ---- Save: tap = active, hold = planned ------------------------------------
  const save = (status: SaveStatus) => {
    const clean = habitTitle.trim();
    if (!clean) return;
    const payload = {
      title: isEditing ? clean : `${emoji} ${clean}`,
      status,
      anchor: habitAnchor,
      durationMin: habitDurationMin,
      daysOfWeek: usesWeekdays && habitDaysOfWeek.length > 0 ? habitDaysOfWeek : undefined,
      skipOnFasting: habitSkipOnFasting || undefined,
      cadence: habitCadence,
      dayOfMonth: habitCadence === 'monthly' ? habitDayOfMonth : undefined,
      biweeklyStartIso: habitCadence === 'biweekly' ? habitBiweeklyStartIso || undefined : undefined,
      fixedTime24: habitFixedTime24 || undefined,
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
            className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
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
            className={`absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-xl flex items-center justify-center text-sm cursor-pointer transition-colors ${
              habitSkipOnFasting
                ? 'bg-[var(--dr-aqua)]/20 ring-1 ring-[var(--dr-aqua)]/50'
                : 'opacity-50 hover:opacity-100'
            }`}
          >
            🌙
          </button>
        </div>

        {/* b) Radial day dial: ring = period, center = duration */}
        <HabitRadialDial habitAnchor={habitAnchor} setHabitAnchor={setHabitAnchor} habitDurationMin={habitDurationMin} setHabitDurationMin={setHabitDurationMin} />

        {/* b2) Time mode: anchor (prayer/sunlight) or fixed HH:MM */}
        <div className="space-y-2">
          <div className="flex gap-1.5" role="group" aria-label="نمط الوقت">
            {([['', '🕌 مرتكز'], ['fixed', '⏰ وقت ثابت']] as const).map(([id, label]) => {
              const on = id === '' ? !habitFixedTime24 : Boolean(habitFixedTime24);
              return (
                <button
                  key={id || 'anchor'}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setHabitFixedTime24(id === '' ? '' : habitFixedTime24 || '08:00')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    on ? 'bg-[var(--dr-aqua)]/20 border-[var(--dr-aqua)]/50 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:bg-white/5'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {habitFixedTime24 && (
            <>
              <input
                type="time"
                value={habitFixedTime24}
                onChange={(e) => setHabitFixedTime24(e.target.value)}
                aria-label="وقت العادة"
                className="w-full rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-sm text-white font-mono-tabular text-center focus:outline-none focus:border-[var(--dr-aqua)]/50"
              />
              {habitConflict.hasConflict && (
                <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1.5">
                  {habitConflict.warnings.map((w) => (
                    <p key={w} className="text-xs text-amber-300">⚠️ {w}</p>
                  ))}
                  {habitConflict.suggestedTime24 && (
                    <button
                      type="button"
                      onClick={() => setHabitFixedTime24(habitConflict.suggestedTime24 as string)}
                      className="w-full py-1.5 rounded-lg bg-amber-500/20 text-amber-200 text-xs font-bold hover:bg-amber-500/30 cursor-pointer"
                    >
                      نقل للوقت المقترح{habitConflict.suggestedTime12Ar ? ` (${habitConflict.suggestedTime12Ar})` : ''}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* c) Cadence chips + per-cadence picker */}
        <div className="space-y-2">
          <div className="flex gap-1.5" role="group" aria-label="التكرار">
            {CADENCES.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={habitCadence === c.id}
                onClick={() => setHabitCadence(c.id)}
                className={`flex-1 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                  habitCadence === c.id ? 'bg-[var(--dr-aqua)]/20 border-[var(--dr-aqua)]/50 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400 hover:bg-white/5'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          {usesWeekdays && <HabitDayChips habitDaysOfWeek={habitDaysOfWeek} setHabitDaysOfWeek={setHabitDaysOfWeek} />}
          {habitCadence === 'biweekly' && (
            <p className="text-[11px] text-zinc-500">يبدأ العدّ من {habitBiweeklyStartIso || 'اليوم'} ويتكرر كل أسبوعين.</p>
          )}
          {habitCadence === 'monthly' && (
            <label className="flex items-center justify-between gap-3 text-xs text-zinc-300">
              <span>يوم الشهر</span>
              <input
                type="number"
                min={1}
                max={31}
                value={habitDayOfMonth}
                onChange={(e) => setHabitDayOfMonth(Math.min(31, Math.max(1, Math.round(Number(e.target.value) || 1))))}
                className="w-20 rounded-xl border border-white/10 bg-black/60 px-2 py-1.5 text-sm text-white text-center font-mono-tabular focus:outline-none focus:border-[var(--dr-aqua)]/50"
              />
            </label>
          )}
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
              {!isEditing && <span className="text-xs font-medium opacity-70">· مطولاً: مؤجلة</span>}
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
