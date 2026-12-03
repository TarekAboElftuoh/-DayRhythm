import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m, animate, useMotionValue } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';
import { emojiCacheKey, getCachedEventEmoji, localEventEmoji, pickEventEmojiWithGemini } from '../../services/gemini/eventEmoji';
import { SCRUB_BORDER } from '../ui/scrub/tokens';
import { haptic } from '../../services/hapticBridge';
import type { HabitCadence } from '../../types/dayrhythm';
import type { DashboardController } from './useDashboardController';
import { HabitRadialDial } from './habitForm/HabitRadialDial';
import { HabitDayChips } from './habitForm/HabitDayChips';
import { mapMinutesToHabitAnchor } from '../../engines/lifeRhythmEngine';
import { HabitMonthDayGrid } from './habitForm/HabitMonthDayGrid';

const HOLD_MS = 450;

type SaveStatus = 'active' | 'planned';

export const HabitFormModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onAddHabit, onUpdateHabit, onDeleteHabit, habitModalOpen, setHabitModalOpen, editingHabitId, habitTitle, setHabitTitle, habitStatus, habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitDaysOfWeek, setHabitDaysOfWeek, habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso, habitFixedTime24, setHabitFixedTime24, habitConflict,
    prayers, dailyRhythmPlan, lifeProfile, sunlightSessions,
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

  return (
    <AnimatePresence>
      {habitModalOpen && (
        <m.div
          key="habit-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.19, ease: 'easeOut' }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isEditing ? 'تعديل العادة' : 'إضافة عادة جديدة'}
        >
          <m.div
            key="habit-modal-panel"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.19, ease: 'easeOut' }}
            className={`w-full max-w-md md:max-w-[540px] max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl ${SCRUB_BORDER} bg-black p-4 sm:p-5 space-y-5`}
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
            className="w-full rounded-xl border border-white/[0.07] bg-black ps-11 pe-11 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[var(--dr-aqua)]/50"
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

        {/* b) Unified 24h smart clock: time + period + duration */}
        <div className="space-y-3">
          <HabitRadialDial
            habitAnchor={habitAnchor} setHabitAnchor={setHabitAnchor}
            habitDurationMin={habitDurationMin} setHabitDurationMin={setHabitDurationMin}
            habitFixedTime24={habitFixedTime24} setHabitFixedTime24={setHabitFixedTime24}
            prayers={prayers} dailyRhythmPlan={dailyRhythmPlan} lifeProfile={lifeProfile} sunlightSessions={sunlightSessions} habitConflict={habitConflict}
          />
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
            <HabitMonthDayGrid value={habitDayOfMonth} onChange={setHabitDayOfMonth} />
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
                <m.circle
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
            className="py-2.5 px-4 rounded-xl border border-white/[0.07] bg-black text-xs text-zinc-300 hover:border-[var(--dr-aqua)]/40 cursor-pointer"
          >
            إلغاء
          </button>
        </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};
