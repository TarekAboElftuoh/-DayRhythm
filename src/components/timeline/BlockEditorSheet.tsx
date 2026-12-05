import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m, useDragControls } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, FastForward, Pencil, Repeat, Sparkles, X } from 'lucide-react';
import { reminderLabelAr } from '../../engines/rhythm/habitReminder';
import { canOverlap, HABIT_EDIT_EVENT } from '../../engines/rhythm/habitOverlap';
import type { AppLanguage, DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h, formatMinutes24h, formatTime24To12h } from '../../engines/prayerEngine';
import {
  checkSmartScheduleConflict,
  formatDurationAr,
  type DayTimelineModel,
  type DayTimelinePlacedItem,
} from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { toOccupiedScheduleBlocks } from './types';
import { SCRUB_SPRING as SHEET_SPRING } from '../ui/scrub/tokens';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { DAY_MIN, DUR_MAX, TimeScrubber, toSpans } from './TimeScrubber';
import { DurationBar } from './DurationBar';
import { EventDeleteRow } from './EventDeleteRow';
import { LockMergeToggle } from '../dashboard/habitForm/LockMergeToggle';
import { rippleShiftFollowingBlocks, type RippleShiftChange } from './timelineRipple';

export const BlockEditorSheet: React.FC<{
  item: DayTimelinePlacedItem | null;
  model: DayTimelineModel;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  todayIso: string;
  language: AppLanguage;
  isSaving: boolean;
  /** Editing غداً: the one-day button must not say "today". */
  futureDay?: boolean;
  onClose: () => void;
  onSave: (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; scope: 'today' | 'permanent' }
  ) => Promise<void>;
  onToggleComplete?: (item: DayTimelinePlacedItem) => void;
  onToggleHabitLockMerge?: (habitId: string) => void;
  onRippleShiftFollowing?: (item: DayTimelinePlacedItem, changes: RippleShiftChange[]) => Promise<void> | void;
  onDeleteEvent?: (item: DayTimelinePlacedItem) => void;
}> = ({
  item, model, prayers, plan, profile, todayIso, language, isSaving, futureDay, onClose, onSave, onToggleComplete, onToggleHabitLockMerge, onRippleShiftFollowing, onDeleteEvent,
}) => {
  const [startMin, setStartMin] = useState(0);
  const [durationMin, setDurationMin] = useState(30);
  // Close only when the press began on the backdrop, so a drag that ends outside the panel keeps edits.
  const pressOnBackdropRef = useRef(false);
  const dragControls = useDragControls();

  useEffect(() => {
    if (!item) return;
    const onBack = (e: Event) => {
      e.preventDefault();
      if (!isSaving) onClose();
    };
    window.addEventListener('dayrhythm:back-press', onBack);
    return () => window.removeEventListener('dayrhythm:back-press', onBack);
  }, [item, isSaving, onClose]);

  useEffect(() => {
    if (!item) return;
    setStartMin(((Math.round(item.startMin) % DAY_MIN) + DAY_MIN) % DAY_MIN);
    setDurationMin(Math.max(1, Math.min(DUR_MAX, Math.round(item.durationMin))));
  }, [item]);

  const time24 = formatMinutes24h(startMin);
  // Read live habit state from model so in-place toggles (like lockMerge) reflect immediately while the sheet stays open.
  const liveHabit = useMemo(
    () => (item?.habit ? (model.placedBlocks.find((p) => p.habit?.id === item.habit!.id)?.habit ?? model.unplacedBlocks.find((u) => u.habit?.id === item.habit!.id)?.habit ?? item.habit) : undefined),
    [item, model.placedBlocks, model.unplacedBlocks]
  );
  // A reminder is a point: no duration, no conflict check, nothing to ripple.
  const reminder = liveHabit?.reminderOnly === true;

  const occupiedBlocks = useMemo(
    () => (item ? toOccupiedScheduleBlocks(model.placedBlocks.filter((p) => !(liveHabit && p.habit && canOverlap(liveHabit, p.habit))), item.id) : []),
    [item, liveHabit, model.placedBlocks]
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
    if (!item || reminder) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    return checkSmartScheduleConflict({
      time24, durationMinutes: durationMin, dateIso: todayIso,
      prayers, plan, profile, occupiedBlocks,
    });
  }, [item, reminder, time24, durationMin, todayIso, prayers, plan, profile, occupiedBlocks]);

  const rippleChanges = useMemo(
    () => (item ? rippleShiftFollowingBlocks({ anchorItem: item, placedBlocks: model.placedBlocks, lockedBlocks: model.lockedBlocks }) : []),
    [item, model.placedBlocks, model.lockedBlocks]
  );

  const applySuggestedTime = () => {
    const match = conflict.suggestedTime24?.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return;
    haptic('click');
    setStartMin(Number(match[1]) * 60 + Number(match[2]));
  };

  return (
    <MotionMaxScope>
      <AnimatePresence>
      {item && (
        <m.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-0 sm:p-4"
          onPointerDown={(e) => {
            pressOnBackdropRef.current = e.target === e.currentTarget;
          }}
          onClick={() => {
            if (pressOnBackdropRef.current && !isSaving) onClose();
          }}
        >
          <m.div
            role="dialog" aria-modal="true" aria-labelledby="block-editor-sheet-title" dir="rtl"
            initial={{ y: 40, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 32, opacity: 0, scale: 0.98 }}
            transition={SHEET_SPRING} onClick={(e) => e.stopPropagation()}
            // Swipe-down dismiss starts from the handle only, so scrubbers and scrolling keep their gestures.
            drag="y" dragControls={dragControls} dragListener={false} dragSnapToOrigin
            dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => { if (!isSaving && (info.offset.y > 100 || info.velocity.y > 500)) onClose(); }}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/[0.07] bg-black p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-5 space-y-4"
          >
            <div className="-mt-4 flex h-8 touch-none items-center justify-center sm:hidden" aria-hidden="true" onPointerDown={(e) => dragControls.start(e)}>
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-lg shrink-0" aria-hidden="true">{item.emoji}</span>
                <div className="min-w-0">
                  <h3 id="block-editor-sheet-title" className="text-sm font-bold text-white truncate">{item.title}</h3>
                  <div className="font-mono-tabular text-xs text-[var(--dr-aqua)]">
                    {reminder ? reminderLabelAr(startMin) : `${formatMinutes12h(startMin, language)} – ${formatMinutes12h(startMin + durationMin, language)} · ${formatDurationAr(durationMin)}`}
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
                {item.habit && (
                  <button
                    type="button" disabled={isSaving} aria-label="تعديل الاسم والتفاصيل"
                    onClick={() => { window.dispatchEvent(new CustomEvent(HABIT_EDIT_EVENT, { detail: { habitId: item.habit!.id } })); onClose(); }}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <Pencil strokeWidth={1.75} className="w-4 h-4" />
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

            {!reminder && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-zinc-300">المدة</div>
                <DurationBar value={durationMin} startMin={startMin} language={language} onChange={setDurationMin} />
              </div>
            )}

            {item.habit && onToggleHabitLockMerge && (
              <LockMergeToggle
                compact
                locked={Boolean(liveHabit?.lockMerge)}
                disabled={isSaving}
                onChange={() => onToggleHabitLockMerge(item.habit!.id)}
              />
            )}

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
                    <m.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={applySuggestedTime}
                      className="shrink-0 inline-flex items-center gap-1 rounded-full border border-[#7FFFD4]/50 bg-[#7FFFD4]/15 px-3 py-1.5 text-xs font-bold text-[var(--dr-aqua)] cursor-pointer"
                    >
                      <Sparkles strokeWidth={1.75} className="w-4 h-4" />
                      <span>تطبيق المقترح ({formatTime24To12h(conflict.suggestedTime24, language)})</span>
                    </m.button>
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
                  <span>{isSaving ? 'جارٍ الحفظ...' : futureDay ? 'تطبيق لغدٍ فقط' : 'تطبيق لليوم فقط'}</span>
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

            {onRippleShiftFollowing && !reminder && (
              <button
                type="button"
                disabled={isSaving || rippleChanges.length === 0}
                onClick={() => {
                  haptic('click');
                  void onRippleShiftFollowing(item, rippleChanges);
                }}
                className="w-full min-h-[44px] rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 text-xs font-semibold text-zinc-200 hover:border-[#7FFFD4]/40 hover:text-[var(--dr-aqua)] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <FastForward strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
                <span>إزاحة ما بعده +15د</span>
                {rippleChanges.length > 0 && (
                  <span className="rounded-full bg-[#7FFFD4]/15 px-1.5 py-0.5 font-mono-tabular text-[11px] text-[var(--dr-aqua)]">
                    {rippleChanges.length}
                  </span>
                )}
              </button>
            )}

            {onDeleteEvent && item.kind === 'event' && (item.googleEventId || item.scheduleBlockId) && (
              <EventDeleteRow
                key={item.id}
                isGoogle={Boolean(item.googleEventId)}
                disabled={isSaving}
                // Close first: the sheet shares the confirm modal's z-index.
                onDelete={() => { onClose(); onDeleteEvent(item); }}
              />
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
    </MotionMaxScope>
  );
};
