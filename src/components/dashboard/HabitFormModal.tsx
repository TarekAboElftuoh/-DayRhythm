import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { CircleCheck, Repeat } from 'lucide-react';
import { useHabitEmoji } from './habitForm/useHabitEmoji';
import { isRangeMagnet } from '../../engines/rhythm/magnetRange';
import { buildHabitPayload } from './habitForm/habitPayload';
import { biweeklyWeekStartOf, claimSubmit, habitSaveTitle, hasHabitName, suggestionFields } from './habitForm/habitSubmit';
import { TITLE_ICON } from '../ui/choiceStyles';
import { dashSheetBackdrop, sheetHandle, sheetTitle } from '../ui/sheetTokens';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { useModalMotion } from '../ui/modalMotion';
import type { DashboardController } from './useDashboardController';
import { HabitRadialDial } from './habitForm/HabitRadialDial';
import { HabitCadencePicker } from './habitForm/HabitCadencePicker';
import { HabitDiscardPrompt } from './habitForm/HabitDiscardPrompt';
import { HabitFormFooter } from './habitForm/HabitFormFooter';
import { HabitFormHeading } from './habitForm/HabitFormHeading';
import { HabitFormOptions } from './habitForm/HabitFormOptions';
import { HabitTitleField } from './habitForm/HabitTitleField';
import { useIsMobileViewport } from '../lifeProfile/types';
import type { DynamicHabit } from '../../types/dayrhythm';
import type { SuhoorPolicy } from '../../types/rhythm/habits';
import { HabitYearNote, SuhoorAsk } from '../habits/SuhoorAsk';
import { draftHabitId, judgeHabitDraft, useHabitYearForm } from '../habits/useHabitYearForm';
import { FormSection } from '../medications/form/FormSection';
import { habitCloseStep } from './habitForm/habitCloseStep';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { cancelSweep, clearSweepOnEnd, triggerSweep } from '../../hooks/useSweep';

export { HabitTitleField } from './habitForm/HabitTitleField';

type SaveStatus = 'active' | 'planned';

export const HabitFormModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onAddHabit, onUpdateHabit, onDeleteHabit, habitModalOpen, setHabitModalOpen, editingHabitId, habitTitle, setHabitTitle, habitStatus, habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitDaysOfWeek, setHabitDaysOfWeek, habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso, habitIntervalDays, setHabitIntervalDays, habitIntervalStartIso, habitFixedTime24, setHabitFixedTime24, habitConflict,
    prayers, dailyRhythmPlan, lifeProfile, sunlightSessions,
    habitMagnet, setHabitMagnet, previewHabitMagnet, todayCairoIso,
    habitSuhoorPolicy, setHabitSuhoorPolicy, habitList, habitReminderOnly, setHabitReminderOnly,
    habitLockMerge, setHabitLockMerge, upcomingLeadDays, setUpcomingLeadDays,
  } = d;
  const isMobile = useIsMobileViewport();
  // Phones fade only (with the backdrop): scaling a tall sheet while it lays out reads as a shake.
  const motion = useModalMotion();
  const panelMotion = isMobile ? {} : motion.panel;
  const isEditing = Boolean(editingHabitId);
  // Every habit: one paused for a trip is left out of `habitList` but can still be edited.
  const saved = (d.habits ?? habitList).find((h) => h.id === editingHabitId);
  const emoji = useHabitEmoji(habitTitle, habitModalOpen, saved?.title);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const pressOnBackdropRef = useRef(false);
  const initialSnapRef = useRef('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const submitRef = useRef(false);
  submitRef.current = habitModalOpen;

  const rangeSlot = habitMagnet && isRangeMagnet(habitMagnet, habitReminderOnly) ? previewHabitMagnet(habitMagnet) : undefined;
  const scheduleFields = buildHabitPayload({
    upcomingLeadDays,
    anchor: habitAnchor, magnet: habitMagnet, durationMin: habitDurationMin, rangeMin: rangeSlot && !rangeSlot.blocked ? rangeSlot.endMin - rangeSlot.startMin : undefined, daysOfWeek: habitDaysOfWeek,
    skipOnFasting: habitSkipOnFasting, cadence: habitCadence, dayOfMonth: habitDayOfMonth, intervalDays: habitIntervalDays, intervalStartIso: habitIntervalStartIso,
    biweeklyStartIso: habitBiweeklyStartIso, biweeklyWeekStart: biweeklyWeekStartOf(saved), fixedTime24: habitFixedTime24, reminderOnly: habitReminderOnly, lockMerge: habitLockMerge,
  });
  const draft: DynamicHabit = {
    ...scheduleFields, id: draftHabitId(editingHabitId), title: habitTitle, status: 'active', completedDates: [],
    suhoorPolicy: habitSuhoorPolicy,
  };
  // The typed duration, not today's range gap: that moves with prayer times and is not an edit.
  const draftSnap = JSON.stringify({ title: habitTitle.trim(), ...scheduleFields, durationMin: habitDurationMin, suhoorPolicy: habitSuhoorPolicy });
  useEffect(() => {
    if (!habitModalOpen) { initialSnapRef.current = ''; setConfirmDiscard(false); return; }
    initialSnapRef.current = draftSnap;
    setConfirmDiscard(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habitModalOpen, editingHabitId]);

  const judged = useMemo(() => (saved && !habitList.includes(saved) ? [...habitList, saved] : habitList), [habitList, saved]);
  const { year, blocked } = useHabitYearForm(JSON.stringify({ ...draft, title: '' }), editingHabitId, judged, habitModalOpen);
  const [suhoorFor, setSuhoorFor] = useState<SaveStatus | null>(null);
  const skipsFasting = habitSkipOnFasting || habitSuhoorPolicy === 'skip-fasting';
  // A question whose reason went away is not open: it must not swallow the next Back.
  const suhoorAsking = suhoorFor && year?.suhoorDays ? suhoorFor : null;
  // Reads the baseline on call, not at render: an effect sets it after the first open render.
  const attemptClose = () => {
    const step = habitCloseStep({ asking: confirmDiscard, suhoorOpen: Boolean(suhoorAsking), baseline: initialSnapRef.current, draft: draftSnap });
    if (step === 'keep-editing') setConfirmDiscard(false);
    else if (step === 'cancel-suhoor') setSuhoorFor(null);
    else if (step === 'ask-discard') setConfirmDiscard(true);
    else setHabitModalOpen(false);
  };
  const attemptCloseRef = useRef(attemptClose);
  attemptCloseRef.current = attemptClose;
  useEffect(() => {
    if (!habitModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') attemptCloseRef.current(); };
    const sweepTimer = window.setTimeout(() => triggerSweep(panelRef.current), 120);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(sweepTimer);
      cancelSweep(panelRef.current);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [habitModalOpen]);
  useBackPressHandler(habitModalOpen, () => attemptCloseRef.current());
  useEffect(() => setSuhoorFor(null), [habitModalOpen, habitMagnet, habitFixedTime24, habitDurationMin, habitReminderOnly, habitSkipOnFasting, habitCadence, habitDaysOfWeek]);

  const save = (status: SaveStatus, suhoorPolicy: SuhoorPolicy | undefined = habitSuhoorPolicy) => {
    if (!hasHabitName(habitTitle)) return;
    // Judged again on the exact values being saved (the note above runs one render behind).
    const verdict = judgeHabitDraft({ ...draft, suhoorPolicy }, saved, judged);
    if (status === 'active' && verdict.blocked) return;
    if (!suhoorPolicy && !skipsFasting && verdict.year?.suhoorDays) {
      setSuhoorFor(status);
      return;
    }
    if (!claimSubmit(submitRef)) return;
    const payload = { title: habitSaveTitle(habitTitle, saved?.title, emoji), status, ...scheduleFields, suhoorPolicy };
    if (editingHabitId && onUpdateHabit) {
      onUpdateHabit(editingHabitId, payload);
    } else if (onAddHabit) {
      onAddHabit(payload);
    }
    setHabitModalOpen(false);
  };
  const tapStatus: SaveStatus = isEditing ? (habitStatus as SaveStatus) : 'active';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {habitModalOpen && (
        <m.div
          key="habit-modal-backdrop" {...motion.backdrop}
          className={dashSheetBackdrop}
          role="dialog" aria-modal="true" aria-label={isEditing ? 'تعديل العادة' : 'إضافة عادة جديدة'}
          onPointerDown={(e) => { pressOnBackdropRef.current = e.target === e.currentTarget; }}
          onClick={() => { if (pressOnBackdropRef.current) attemptClose(); pressOnBackdropRef.current = false; }}
        >
          <m.div
            key="habit-modal-panel" ref={panelRef} data-sweep-scope="modal" {...panelMotion}
            onClick={(e) => e.stopPropagation()}
            onAnimationEnd={(e) => { if (e.target === panelRef.current) clearSweepOnEnd(panelRef.current, e.animationName); }}
            // Flexible mobile height so virtual keyboard does not crush the sheet.
            className="flex flex-col gap-3 sm:gap-4 overflow-clip w-full max-w-md md:max-w-[540px] lg:max-w-[1000px] max-h-full sm:max-h-[min(88dvh,780px)] lg:h-[min(94dvh,780px)] lg:max-h-none rounded-[28px] sm:rounded-2xl border border-[var(--dr-hairline)] bg-[var(--dr-modal-surface)] text-[var(--text-primary)] px-5 pt-3 pb-0 sm:p-5 lg:[--habit-dial:calc(min(94dvh,780px)_-_308px)]"
          >
        <div aria-hidden="true" className={`${sheetHandle} mt-0! -mb-2`} />
        <div className="flex items-center justify-between gap-2">
          <h2 className={`${sheetTitle} flex items-center gap-2.5`}>
            <CircleCheck strokeWidth={1.75} className={TITLE_ICON} aria-hidden="true" />
            <span>{isEditing ? 'تعديل العادة' : 'إضافة عادة جديدة'}</span>
          </h2>
          <ModalCloseButton onClose={attemptClose} />
        </div>

        {/* Phone: one column. PC: dial beside the controls. */}
        <div dir="rtl" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable] flex flex-col gap-3 [&>*]:shrink-0 lg:grid lg:grid-cols-[var(--habit-dial)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:content-start lg:gap-x-6 lg:gap-y-2.5">
        {/* a) Top input: emoji (start) · name · crescent fasting toggle (end) */}
        <HabitTitleField
          habitTitle={habitTitle} setHabitTitle={setHabitTitle} emoji={emoji}
          isEditing={isEditing} skipsFasting={skipsFasting}
          onToggleSkipFasting={() => {
            setHabitSkipOnFasting(!skipsFasting);
            if (habitSuhoorPolicy === 'skip-fasting') setHabitSuhoorPolicy(undefined);
          }}
        />

        {/* b) Unified 24h smart clock: time + period + duration */}
        <HabitRadialDial
          habitName={splitLeadingEmoji(habitTitle, '').cleanTitle.trim() || habitTitle.trim() || 'العادة'} habitEmoji={emoji || splitLeadingEmoji(habitTitle, '').emoji || splitLeadingEmoji(saved?.title ?? '').emoji}
          reminderOnly={habitReminderOnly} onToggleReminder={() => setHabitReminderOnly(!habitReminderOnly)}
          habitAnchor={habitAnchor} setHabitAnchor={setHabitAnchor}
          habitDurationMin={habitDurationMin} setHabitDurationMin={setHabitDurationMin}
          habitFixedTime24={habitFixedTime24} setHabitFixedTime24={setHabitFixedTime24}
          prayers={prayers} dailyRhythmPlan={dailyRhythmPlan} lifeProfile={lifeProfile} sunlightSessions={sunlightSessions} habitConflict={habitConflict}
          habitMagnet={habitMagnet} setHabitMagnet={setHabitMagnet} previewHabitMagnet={previewHabitMagnet} todayCairoIso={todayCairoIso}
          habitList={habitList} editingHabitId={editingHabitId} habitSuhoorPolicy={habitSuhoorPolicy}
        />

        {/* c) Cadence chips + per-cadence picker */}
        <div className="lg:col-start-2 lg:row-start-3">
          <HabitFormHeading icon={<Repeat strokeWidth={1.75} />}>التكرار</HabitFormHeading>
          <HabitCadencePicker
            upcomingLeadDays={upcomingLeadDays} setUpcomingLeadDays={setUpcomingLeadDays}
            habitCadence={habitCadence} setHabitCadence={setHabitCadence}
            habitDaysOfWeek={habitDaysOfWeek} setHabitDaysOfWeek={setHabitDaysOfWeek}
            habitDayOfMonth={habitDayOfMonth}
            habitIntervalDays={habitIntervalDays} setHabitIntervalDays={setHabitIntervalDays} habitIntervalStartIso={habitIntervalStartIso}
            habitBiweeklyStartIso={habitBiweeklyStartIso}
          />
        </div>

        <HabitFormOptions
          locked={habitLockMerge} onLocked={setHabitLockMerge} saved={saved} today={todayCairoIso}
          pause={lifeProfile.habitPause} onUpdateHabit={onUpdateHabit}
        />
        </div>

        <FormSection view={suhoorAsking ? 'suhoor' : 'note'}>
        {suhoorAsking && year ? (
          <SuhoorAsk
            days={year.suhoorDays} onChoose={(policy) => { setHabitSuhoorPolicy(policy); save(suhoorAsking, policy); }}
            onCancel={() => setSuhoorFor(null)}
          />
        ) : (
          <HabitYearNote
            year={year} blocked={blocked}
            onApply={(s) => {
              const next = suggestionFields(s, prayers, dailyRhythmPlan);
              if (next) { setHabitMagnet(next.magnet); setHabitAnchor(next.anchor); setHabitFixedTime24(next.fixedTime24); }
            }}
          />
        )}
        </FormSection>

        <FormSection view={confirmDiscard ? 'discard' : 'footer'}>
        {confirmDiscard ? (
          <HabitDiscardPrompt onKeep={() => setConfirmDiscard(false)} onDiscard={() => { setConfirmDiscard(false); setHabitModalOpen(false); }} />
        ) : (
          <HabitFormFooter
            isEditing={isEditing}
            canSave={hasHabitName(habitTitle) && !(blocked && tapStatus === 'active')}
            canDefer={hasHabitName(habitTitle)}
            onSaveDeferred={() => save('planned')}
            onSaveTap={() => save(tapStatus)}
            onDelete={isEditing && onDeleteHabit && editingHabitId ? () => { if (!claimSubmit(submitRef)) return; onDeleteHabit(editingHabitId); setHabitModalOpen(false); } : undefined}
          />
        )}
        </FormSection>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
