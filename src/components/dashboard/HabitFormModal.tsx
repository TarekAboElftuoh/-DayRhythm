import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m, animate, useMotionValue } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';
import { useHabitEmoji } from './habitForm/useHabitEmoji';
import { buildHabitPayload } from './habitForm/habitPayload';
import { SCRUB_BORDER } from '../ui/scrub/tokens';
import { haptic } from '../../services/hapticBridge';
import type { DashboardController } from './useDashboardController';
import { HabitRadialDial } from './habitForm/HabitRadialDial';
import { HabitCadencePicker } from './habitForm/HabitCadencePicker';
import type { DynamicHabit } from '../../types/dayrhythm';
import type { SuhoorPolicy } from '../../types/rhythm/habits';
import { magnetBackupAnchor } from '../../engines/rhythm/habitMagnet';
import { HabitYearNote, SuhoorAsk } from '../habits/SuhoorAsk';
import { draftHabitId, judgeHabitDraft, useHabitEditRequest, useHabitYearForm } from '../habits/useHabitYearForm';
import { OverlapAsk, OverlapPairs } from '../habits/OverlapAsk';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';

const HOLD_MS = 450;

type SaveStatus = 'active' | 'planned';

export const HabitFormModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onAddHabit, onUpdateHabit, onDeleteHabit, habitModalOpen, setHabitModalOpen, editingHabitId, habitTitle, setHabitTitle, habitStatus, habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitDaysOfWeek, setHabitDaysOfWeek, habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso, habitFixedTime24, setHabitFixedTime24, habitConflict,
    prayers, dailyRhythmPlan, lifeProfile, sunlightSessions,
    habitMagnet, setHabitMagnet, previewHabitMagnet, todayCairoIso,
    habitSuhoorPolicy, setHabitSuhoorPolicy, habitList, habitReminderOnly, setHabitReminderOnly, openEditHabitModal,
  } = d;
  useHabitEditRequest(habitList, openEditHabitModal);
  const isEditing = Boolean(editingHabitId);
  const emoji = useHabitEmoji(habitTitle, habitModalOpen, isEditing);
  const holdTimer = useRef<number | null>(null);
  const holdFired = useRef(false);
  const holdProgress = useMotionValue(0);

  useEffect(() => () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
  }, []);

  const scheduleFields = buildHabitPayload({
    anchor: habitAnchor, magnet: habitMagnet, durationMin: habitDurationMin, daysOfWeek: habitDaysOfWeek,
    skipOnFasting: habitSkipOnFasting, cadence: habitCadence, dayOfMonth: habitDayOfMonth,
    biweeklyStartIso: habitBiweeklyStartIso, fixedTime24: habitFixedTime24, reminderOnly: habitReminderOnly,
  });
  const saved = habitList.find((h) => h.id === editingHabitId);
  const draft: DynamicHabit = {
    ...scheduleFields, id: draftHabitId(editingHabitId), title: habitTitle, status: 'active', completedDates: [],
    suhoorPolicy: habitSuhoorPolicy, allowOverlapWith: saved?.allowOverlapWith,
  };
  const { year, blocked } = useHabitYearForm(JSON.stringify({ ...draft, title: '' }), editingHabitId, habitList, habitModalOpen);
  /** The status waiting for the Suhoor answer. */
  const [suhoorFor, setSuhoorFor] = useState<SaveStatus | null>(null);
  useEffect(() => setSuhoorFor(null), [habitModalOpen, habitMagnet, habitFixedTime24, habitDurationMin, habitReminderOnly]);
  const skipsFasting = habitSkipOnFasting || habitSuhoorPolicy === 'skip-fasting';

  // ---- Save: tap = active, hold = planned ------------------------------------
  const save = (status: SaveStatus, suhoorPolicy: SuhoorPolicy | undefined = habitSuhoorPolicy) => {
    const clean = habitTitle.trim();
    if (!clean) return;
    // Judged again on the exact values being saved (the note above runs one render behind).
    const verdict = judgeHabitDraft({ ...draft, suhoorPolicy }, saved, habitList);
    if (status === 'active' && verdict.blocked) return;
    if (!suhoorPolicy && !skipsFasting && verdict.year?.suhoorDays) {
      setSuhoorFor(status);
      return;
    }
    const payload = {
      title: isEditing || !emoji ? clean : `${emoji} ${clean}`,
      status,
      ...scheduleFields,
      suhoorPolicy,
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
            // Fixed height: nothing the user picks may move the dial or the buttons.
            className={`flex flex-col gap-4 w-full max-w-md md:max-w-[540px] lg:max-w-[1000px] h-[88dvh] sm:h-[min(88dvh,780px)] lg:h-[min(92dvh,730px)] rounded-t-3xl sm:rounded-2xl ${SCRUB_BORDER} bg-black p-4 sm:p-5 lg:[--habit-dial:min(560px,calc(92dvh_-_170px))]`}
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

        {/* Phone: one column. PC: dial beside the controls. */}
        <div dir="rtl" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable] flex flex-col gap-3 [&>*]:shrink-0 lg:grid lg:grid-cols-[var(--habit-dial)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:content-start lg:gap-x-6 lg:gap-y-2">
        {/* a) Top input: emoji (start) · name · crescent fasting toggle (end) */}
        <div className="relative lg:col-start-2 lg:row-start-1">
          <span aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 text-base">
            {isEditing ? splitLeadingEmoji(habitTitle).emoji : emoji || '📌'}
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
            aria-pressed={skipsFasting}
            aria-label="تخطي أيام الصيام"
            title="تخطي أيام الصيام"
            onClick={() => {
              setHabitSkipOnFasting(!skipsFasting);
              if (habitSuhoorPolicy === 'skip-fasting') setHabitSuhoorPolicy(undefined);
            }}
            className={`absolute end-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-xl flex items-center justify-center text-sm cursor-pointer transition-colors ${
              skipsFasting
                ? 'bg-[var(--dr-aqua)]/20 ring-1 ring-[var(--dr-aqua)]/50'
                : 'opacity-50 hover:opacity-100'
            }`}
          >
            🌙
          </button>
        </div>

        {/* b) Unified 24h smart clock: time + period + duration */}
        <HabitRadialDial
          habitName={habitTitle.trim() || 'العادة'} habitEmoji={emoji || saved?.title.split(' ')[0] || '📌'}
          reminderOnly={habitReminderOnly} onToggleReminder={() => setHabitReminderOnly(!habitReminderOnly)}
          habitAnchor={habitAnchor} setHabitAnchor={setHabitAnchor}
          habitDurationMin={habitDurationMin} setHabitDurationMin={setHabitDurationMin}
          habitFixedTime24={habitFixedTime24} setHabitFixedTime24={setHabitFixedTime24}
          prayers={prayers} dailyRhythmPlan={dailyRhythmPlan} lifeProfile={lifeProfile} sunlightSessions={sunlightSessions} habitConflict={habitConflict}
          habitMagnet={habitMagnet} setHabitMagnet={setHabitMagnet} previewHabitMagnet={previewHabitMagnet} todayCairoIso={todayCairoIso}
        />

        {/* c) Cadence chips + per-cadence picker */}
        <HabitCadencePicker
          habitCadence={habitCadence} setHabitCadence={setHabitCadence}
          habitDaysOfWeek={habitDaysOfWeek} setHabitDaysOfWeek={setHabitDaysOfWeek}
          habitDayOfMonth={habitDayOfMonth} setHabitDayOfMonth={setHabitDayOfMonth}
          habitBiweeklyStartIso={habitBiweeklyStartIso}
        />
        </div>

        {suhoorFor && year?.suhoorDays ? (
          <SuhoorAsk
            days={year.suhoorDays}
            onChoose={(policy) => { setHabitSuhoorPolicy(policy); save(suhoorFor, policy); }}
            onCancel={() => setSuhoorFor(null)}
          />
        ) : (
          <HabitYearNote
            year={year}
            blocked={blocked}
            onApply={(s) => {
              if (s.magnet) { setHabitMagnet(s.magnet); setHabitAnchor(magnetBackupAnchor(s.magnet)); }
              if (s.fixedTime24) setHabitFixedTime24(s.fixedTime24);
            }}
          />
        )}

        {/* Overlap: offered for a saved habit in the way; allowed pairs can be removed here. */}
        {editingHabitId && year?.habitClashWithId && (
          <div className="flex justify-center"><OverlapAsk habitId={editingHabitId} otherId={year.habitClashWithId} /></div>
        )}
        {saved && <OverlapPairs habit={saved} habits={habitList} />}

        {/* d) Save: tap = active, hold 450ms = مؤجلة */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={!habitTitle.trim() || blocked}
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
