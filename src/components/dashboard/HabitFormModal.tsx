import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { CheckCircle2, Moon, Pin, X } from 'lucide-react';
import { useHabitEmoji } from './habitForm/useHabitEmoji';
import { isRangeMagnet } from '../../engines/rhythm/magnetRange';
import { buildHabitPayload } from './habitForm/habitPayload';
import { dashSheetBackdrop, glassSurface, sheetHandle } from '../ui/sheetTokens';
import type { DashboardController } from './useDashboardController';
import { HabitRadialDial } from './habitForm/HabitRadialDial';
import { HabitCadencePicker } from './habitForm/HabitCadencePicker';
import { HabitFormFooter } from './habitForm/HabitFormFooter';
import { HabitPauseControls } from './habitForm/HabitPauseChip';
import { useHoldToSave } from './habitForm/useHoldToSave';
import type { DynamicHabit } from '../../types/dayrhythm';
import type { SuhoorPolicy } from '../../types/rhythm/habits';
import { magnetBackupAnchor } from '../../engines/rhythm/habitMagnet';
import { HabitYearNote, SuhoorAsk } from '../habits/SuhoorAsk';
import { draftHabitId, judgeHabitDraft, useHabitEditRequest, useHabitYearForm } from '../habits/useHabitYearForm';
import { LockMergeToggle } from './habitForm/LockMergeToggle';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { cancelSweep, clearSweepOnEnd, triggerSweep } from '../../hooks/useSweep';

type SaveStatus = 'active' | 'planned';

export const HabitFormModal: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    onAddHabit, onUpdateHabit, onDeleteHabit, habitModalOpen, setHabitModalOpen, editingHabitId, habitTitle, setHabitTitle, habitStatus, habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitDaysOfWeek, setHabitDaysOfWeek, habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso, habitFixedTime24, setHabitFixedTime24, habitConflict,
    prayers, dailyRhythmPlan, lifeProfile, sunlightSessions,
    habitMagnet, setHabitMagnet, previewHabitMagnet, todayCairoIso,
    habitSuhoorPolicy, setHabitSuhoorPolicy, habitList, habitReminderOnly, setHabitReminderOnly, openEditHabitModal,
    habitLockMerge, setHabitLockMerge,
  } = d;
  useHabitEditRequest(habitList, openEditHabitModal);
  const isEditing = Boolean(editingHabitId);
  const saved = habitList.find((h) => h.id === editingHabitId);
  const emoji = useHabitEmoji(habitTitle, habitModalOpen, saved?.title);

  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!habitModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHabitModalOpen(false);
    };
    const sweepTimer = window.setTimeout(() => triggerSweep(panelRef.current), 200);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(sweepTimer);
      cancelSweep(panelRef.current);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [habitModalOpen, setHabitModalOpen]);

  const rangeSlot = habitMagnet && isRangeMagnet(habitMagnet, habitReminderOnly) ? previewHabitMagnet(habitMagnet) : undefined;
  const scheduleFields = buildHabitPayload({
    anchor: habitAnchor, magnet: habitMagnet, durationMin: habitDurationMin, rangeMin: rangeSlot && !rangeSlot.blocked ? rangeSlot.endMin - rangeSlot.startMin : undefined, daysOfWeek: habitDaysOfWeek,
    skipOnFasting: habitSkipOnFasting, cadence: habitCadence, dayOfMonth: habitDayOfMonth,
    biweeklyStartIso: habitBiweeklyStartIso, fixedTime24: habitFixedTime24, reminderOnly: habitReminderOnly, lockMerge: habitLockMerge,
  });
  const draft: DynamicHabit = {
    ...scheduleFields, id: draftHabitId(editingHabitId), title: habitTitle, status: 'active', completedDates: [],
    suhoorPolicy: habitSuhoorPolicy, allowOverlapWith: saved?.allowOverlapWith,
  };
  const { year, blocked } = useHabitYearForm(JSON.stringify({ ...draft, title: '' }), editingHabitId, habitList, habitModalOpen);
  const [suhoorFor, setSuhoorFor] = useState<SaveStatus | null>(null);
  useBackPressHandler(habitModalOpen, () => (suhoorFor ? setSuhoorFor(null) : setHabitModalOpen(false)));
  useEffect(() => setSuhoorFor(null), [habitModalOpen, habitMagnet, habitFixedTime24, habitDurationMin, habitReminderOnly]);
  const skipsFasting = habitSkipOnFasting || habitSuhoorPolicy === 'skip-fasting';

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
    const savedLead = saved ? splitLeadingEmoji(saved.title, '').emoji : '';
    const cleanBody = savedLead && clean.startsWith(savedLead)
      ? clean.slice(savedLead.length).trim()
      : clean;
    const payload = {
      title: emoji && cleanBody ? `${emoji} ${cleanBody}` : clean,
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
  const tapStatus: SaveStatus = isEditing ? (habitStatus as SaveStatus) : 'active';
  const hold = useHoldToSave(Boolean(habitTitle.trim()), () => save(tapStatus), () => save('planned'));

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {habitModalOpen && (
        <m.div
          key="habit-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.19, ease: 'easeOut' }} className={dashSheetBackdrop}
          role="dialog" aria-modal="true" aria-label={isEditing ? 'تعديل العادة' : 'إضافة عادة جديدة'}
          onClick={(e) => { if (e.target === e.currentTarget) setHabitModalOpen(false); }}
        >
          <m.div
            key="habit-modal-panel" ref={panelRef} data-sweep-scope="modal" initial={{ opacity: 0, scale: 0.96, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }} transition={{ duration: 0.19, ease: 'easeOut' }}
            onAnimationEnd={(e) => { if (e.target === panelRef.current) clearSweepOnEnd(panelRef.current, e.animationName); }}
            // Flexible mobile height so virtual keyboard does not crush the sheet.
            className={`flex flex-col gap-3 sm:gap-4 w-full max-w-md md:max-w-[540px] lg:max-w-[1000px] max-h-full sm:max-h-[min(88dvh,780px)] lg:h-[min(92dvh,730px)] rounded-[28px] sm:rounded-2xl border ${glassSurface} text-[var(--text-primary)] px-4 pt-3 pb-0 sm:p-5 lg:[--habit-dial:min(560px,calc(92dvh_-_170px))]`}
          >
        <div className={sheetHandle} aria-hidden />
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--dr-aqua)]" />
            <span>{isEditing ? 'تعديل العادة' : 'إضافة عادة جديدة'}</span>
          </h3>
          <button
            type="button"
            onClick={() => setHabitModalOpen(false)}
            className="flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--border-locked)] cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Phone: one column. PC: dial beside the controls. */}
        <div dir="rtl" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable] flex flex-col gap-3 [&>*]:shrink-0 lg:grid lg:grid-cols-[var(--habit-dial)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:content-start lg:gap-x-6 lg:gap-y-2">
        {/* a) Top input: emoji (start) · name · crescent fasting toggle (end) */}
        <div className="relative lg:col-start-2 lg:row-start-1">
          <span aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-base text-[var(--text-muted)]">
            {(emoji || (isEditing ? splitLeadingEmoji(habitTitle).emoji : '')) || (
              <Pin size={16} strokeWidth={1.5} aria-hidden="true" />
            )}
          </span>
          <input
            type="text"
            value={habitTitle}
            onChange={(e) => setHabitTitle(e.target.value)}
            placeholder="مثال: مشي صباحي أو قراءة 20 صفحة"
            className="w-full min-h-11 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white ps-11 pe-12 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)]/50"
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
            className={`absolute end-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl flex items-center justify-center text-sm cursor-pointer transition-colors ${
              skipsFasting
                ? 'bg-[var(--dr-aqua)]/20 ring-1 ring-[var(--dr-aqua)]/50'
                : 'opacity-50 hover:opacity-100'
            }`}
          >
            <Moon size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {/* b) Unified 24h smart clock: time + period + duration */}
        <HabitRadialDial
          habitName={habitTitle.trim() || 'العادة'} habitEmoji={emoji || (isEditing ? splitLeadingEmoji(habitTitle).emoji : saved?.title.split(' ')[0] || '📌')}
          reminderOnly={habitReminderOnly} onToggleReminder={() => setHabitReminderOnly(!habitReminderOnly)}
          habitAnchor={habitAnchor} setHabitAnchor={setHabitAnchor}
          habitDurationMin={habitDurationMin} setHabitDurationMin={setHabitDurationMin}
          habitFixedTime24={habitFixedTime24} setHabitFixedTime24={setHabitFixedTime24}
          prayers={prayers} dailyRhythmPlan={dailyRhythmPlan} lifeProfile={lifeProfile} sunlightSessions={sunlightSessions} habitConflict={habitConflict}
          habitMagnet={habitMagnet} setHabitMagnet={setHabitMagnet} previewHabitMagnet={previewHabitMagnet} todayCairoIso={todayCairoIso}
        />

        {/* c) Cadence chips + per-cadence picker */}
        <div className="space-y-2 lg:col-start-2 lg:row-start-4">
          <HabitCadencePicker
            habitCadence={habitCadence} setHabitCadence={setHabitCadence}
            habitDaysOfWeek={habitDaysOfWeek} setHabitDaysOfWeek={setHabitDaysOfWeek}
            habitDayOfMonth={habitDayOfMonth} setHabitDayOfMonth={setHabitDayOfMonth}
            habitBiweeklyStartIso={habitBiweeklyStartIso}
          />
          <div className="lg:hidden"><LockMergeToggle locked={habitLockMerge} onChange={setHabitLockMerge} /></div>
          {saved && onUpdateHabit && (
            <HabitPauseControls key={saved.id} habit={saved} today={todayCairoIso} pause={lifeProfile.habitPause}
              onHabitDayAction={(habitDayAction) => { const patch = { ...saved, habitDayAction }; onUpdateHabit(saved.id, patch); }} />
          )}
        </div>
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

        {/* d) Save: tap = active, hold 450ms = مؤجلة */}
        <HabitFormFooter
          aside={<LockMergeToggle compact locked={habitLockMerge} onChange={setHabitLockMerge} />}
          isEditing={isEditing}
          canSave={Boolean(habitTitle.trim()) && !blocked}
          holdProgress={hold.holdProgress}
          onSaveHoldStart={hold.startHold}
          onSaveHoldEnd={hold.clearHold}
          onSaveDeferred={hold.onDeferred}
          onSaveTap={hold.onTap}
          onCancel={() => setHabitModalOpen(false)}
          onDelete={isEditing && onDeleteHabit && editingHabitId ? () => { onDeleteHabit(editingHabitId); setHabitModalOpen(false); } : undefined}
        />
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
