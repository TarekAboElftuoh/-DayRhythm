import { ModalCloseButton } from '../ui/ModalCloseButton';
import React, { useRef } from 'react';
import { useBlockEditorFocus } from './useBlockEditorFocus';
import { useSheetSweep } from './useSheetSweep';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useDragControls } from 'framer-motion';
import { Clock, Pencil, Timer } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';
import { HABIT_EDIT_EVENT } from '../../engines/rhythm/habitOverlap';
import type { AppLanguage, DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr, type DayTimelineModel, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { SCRUB_SPRING as SHEET_SPRING } from '../ui/scrub/tokens';
import { TimeScrubber } from './TimeScrubber';
import { DurationBar } from './DurationBar';
import { LockMergeToggle } from '../dashboard/habitForm/LockMergeToggle';
import type { RippleShiftPreset } from './timelineRipple';
import { BlockEditorFooter } from './BlockEditorFooter';
import { initialDraft, shouldSkipHabitSave, useBlockEditorDraft, willDetachHabitMagnet } from './useBlockEditorDraft';
import { TaskBlockDetails } from './TaskBlockDetails';
import { ownEmoji } from './kindMark';
import { TaskGridVisibilityRow } from './TaskGridVisibilityRow';
import { sheetBackdrop, sheetPanel, sheetTitle } from '../ui/sheetTokens';
import { useDayTaskStore } from '../tasks/DayTaskStoreContext';
import { useTaskEditorHost } from '../tasks/TaskEditorHostContext';
import { ConfirmCheckButton } from './ConfirmCheckButton';
import { EventSheetLayout } from '../eventSheet/EventSheetLayout';
import { EventSheetFooter } from '../eventSheet/EventSheetFooter';
import { EventEditBody } from '../eventSheet/EventEditBody';
import { useEventEditDraft, type UpdateEventDetails } from '../eventSheet/useEventEditDraft';
import { TimeRange, TimeText } from '../ui/TimeText';

export const BlockEditorSheet: React.FC<{
  item: DayTimelinePlacedItem | null;
  model: DayTimelineModel;
  occupiedPlacedBlocks?: DayTimelinePlacedItem[];
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  todayIso: string;
  language: AppLanguage;
  isSaving: boolean;
  /** Editing غداً: the one-day button must not say "today". */
  futureDay?: boolean;
  onClose: () => void;
  onSave: (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number; scope: 'today' | 'permanent' }) => Promise<void>;
  onToggleComplete?: (item: DayTimelinePlacedItem) => void;
  onToggleHabitLockMerge?: (habitId: string) => void;
  onRippleShiftFollowing?: (preset: RippleShiftPreset) => Promise<void> | void;
  onDeleteEvent?: (item: DayTimelinePlacedItem) => void;
  /** DayTask only: back to تحتاج توظيف (time cleared, date kept). */
  onMoveToUnplaced?: (item: DayTimelinePlacedItem) => Promise<void> | void;
  onDeleteDayTask?: (dayTaskId: string) => void;
  calendarConnected?: boolean;
  onUpdateEventDetails?: UpdateEventDetails;
}> = ({
  item, model, occupiedPlacedBlocks, prayers, plan, profile, todayIso, language, isSaving, futureDay, onClose, onSave, onToggleComplete, onToggleHabitLockMerge,
  onRippleShiftFollowing, onDeleteEvent, onMoveToUnplaced, onDeleteDayTask, calendarConnected, onUpdateEventDetails,
}) => {
  const store = useDayTaskStore();
  const task = item?.dayTaskId ? store?.get(item.dayTaskId) : undefined;
  const {
    startMin, setStartMin, durationMin, setDurationMin, liveHabit, reminder, point, busySpans, lockedSpans, conflict, ripplePresets, applySuggestedTime,
  } = useBlockEditorDraft({ item, model, occupiedPlacedBlocks, prayers, plan, profile, todayIso, isSaving, onClose, allowOverlap: task && Boolean(task.allowOverlap) });
  // Close only when the press began on the backdrop, so a drag that ends outside the panel keeps edits.
  const pressOnBackdropRef = useRef(false);
  const dragControls = useDragControls();
  const openTaskEditor = useTaskEditorHost();
  // `item` is a snapshot: take title and block from the model, so a saved rename is never written back over.
  const live = item ? model.placedBlocks.find((b) => b.id === item.id) : undefined;
  const shown = item && live ? { ...item, title: live.title, scheduleBlock: live.scheduleBlock } : item;
  const isEvent = shown?.kind === 'event';
  const panelRef = useSheetSweep(Boolean(shown && !isEvent));
  const seed = shown ? initialDraft(shown) : { startMin: 0, durationMin: 0 };
  const eventDraft = useEventEditDraft({
    item: isEvent ? shown : null, seedStartMin: seed.startMin, startMin, seedDurationMin: seed.durationMin, durationMin,
    calendarConnected, isSaving, onUpdateEventDetails, onSaveTime: onSave, onClose,
  });
  const saving = isEvent ? eventDraft.busy : isSaving;
  const { dialogRef, onDialogKeyDown } = useBlockEditorFocus(Boolean(item && shown), saving, onClose);
  const setDialogNode = (node: HTMLDivElement | null) => {
    dialogRef.current = node;
    if (!isEvent) panelRef.current = node;
  };
  const timeLabel = reminder ? <>تذكير · <TimeText value={formatMinutes12h(startMin, language)} /></>
    : point ? <TimeText value={formatMinutes12h(startMin, language)} />
      : <><TimeRange from={formatMinutes12h(startMin, language)} to={formatMinutes12h(startMin + durationMin, language)} /> · {formatDurationAr(durationMin)}</>;

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {item && shown && (
        <m.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          className={sheetBackdrop}
          onPointerDown={(e) => { pressOnBackdropRef.current = e.target === e.currentTarget; }}
          onClick={() => { if (pressOnBackdropRef.current && !saving) onClose(); }}
        >
          <m.div
            ref={setDialogNode} data-sweep-scope={isEvent ? undefined : 'modal'} tabIndex={-1}
            role="dialog" aria-modal="true" aria-labelledby="block-editor-sheet-title" dir="rtl"
            initial={{ y: 40, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 32, scale: 0.98 }}
            // The backdrop's fade covers the panel (see modalMotion). The drag owns `y`, so this panel gets its own layer instead of one transform string.
            style={{ willChange: 'transform' }} transition={SHEET_SPRING} onClick={(e) => e.stopPropagation()} onKeyDown={onDialogKeyDown}
            // Swipe-down dismiss starts from the handle only, so scrubbers and scrolling keep their gestures.
            drag="y" dragControls={dragControls} dragListener={false} dragSnapToOrigin
            dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => { if (!saving && (info.offset.y > 100 || info.velocity.y > 500)) onClose(); }}
            className={isEvent
              ? 'flex w-full max-w-md max-h-full outline-none'
              : `${sheetPanel} overflow-y-auto py-4 px-5 space-y-4 outline-none`}
          >
            {isEvent ? (
              <EventSheetLayout
                titleId="block-editor-sheet-title"
                onDragHandlePointerDown={(e) => dragControls.start(e)}
                header={
                  <div className="flex items-center justify-between gap-2">
                    <h2 id="block-editor-sheet-title" className={sheetTitle}>تعديل الحدث</h2>
                    <div className="flex items-center gap-1 shrink-0">
                      {onToggleComplete && <ConfirmCheckButton key={item.id} completed={item.completed} disabled={saving} onConfirm={() => { onToggleComplete(shown); onClose(); }} />}
                      <fieldset disabled={saving} className="shrink-0"><ModalCloseButton onClose={onClose} /></fieldset>
                    </div>
                  </div>
                }
                footer={
                  <EventSheetFooter
                    primaryLabel={saving ? 'جارٍ الحفظ' : 'حفظ التعديلات'}
                    onPrimary={() => { void eventDraft.saveAll(); }}
                    disabled={!eventDraft.canSave} busy={saving} onCancel={onClose} cancelLabel="إلغاء"
                  />
                }
              >
                <EventEditBody
                  key={item.id} item={shown} language={language}
                  title={eventDraft.title} onTitleChange={eventDraft.setTitle}
                  description={eventDraft.description} onDescriptionChange={eventDraft.setDescription}
                  seedTitle={eventDraft.seedTitle} fullDescriptionText={eventDraft.fullDescriptionText}
                  editable={eventDraft.editable} allowOverlap={eventDraft.allowOverlap} onAllowOverlapChange={eventDraft.setAllowOverlap}
                  startMin={startMin} durationMin={durationMin} point={point}
                  busySpans={busySpans} lockedSpans={lockedSpans} conflict={conflict} ripplePresets={ripplePresets}
                  isSaving={saving} onStartChange={setStartMin} onDurationChange={setDurationMin}
                  onApplySuggested={applySuggestedTime} onRippleShiftFollowing={onRippleShiftFollowing}
                  onDeleteEvent={onDeleteEvent} onClose={onClose}
                />
              </EventSheetLayout>
            ) : (
              <>
                <div className="-mt-4 -mb-5 flex h-11 touch-none items-start justify-center pt-2.5 sm:hidden" aria-hidden="true" onPointerDown={(e) => dragControls.start(e)}>
                  <div className="w-10 h-1 rounded-full bg-ink/20" />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {ownEmoji(item.emoji) && <FluentEmoji emoji={item.emoji} size={18} className="mt-1 shrink-0" />}
                    <div className="min-w-0">
                      <h2 id="block-editor-sheet-title" className={`${sheetTitle} line-clamp-2 break-words`}><bdi>{shown.title}</bdi></h2>
                      <div className="font-mono-tabular dr-phone-meta text-xs font-medium! text-[var(--dr-ink-on-wash)]">{timeLabel}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onToggleComplete && (
                      <ConfirmCheckButton key={item.id} completed={item.completed} disabled={isSaving} onConfirm={() => { onToggleComplete(shown); onClose(); }} />
                    )}
                    {task && openTaskEditor && (
                      <GlassButton size="icon" disabled={isSaving} className="h-11 w-11" aria-label="تعديل المهمة" onClick={() => { openTaskEditor(task.id); onClose(); }}>
                        <Pencil strokeWidth={1.75} className="w-4 h-4" />
                      </GlassButton>
                    )}
                    {item.habit && (
                      <GlassButton
                        size="icon" disabled={isSaving} aria-label="تعديل الاسم والتفاصيل"
                        onClick={() => { window.dispatchEvent(new CustomEvent(HABIT_EDIT_EVENT, { detail: { habitId: item.habit!.id } })); onClose(); }}
                      >
                        <Pencil strokeWidth={1.75} className="w-4 h-4" />
                      </GlassButton>
                    )}
                    <fieldset disabled={saving} className="shrink-0"><ModalCloseButton onClose={onClose} /></fieldset>
                  </div>
                </div>
                {item.dayTaskId && <TaskBlockDetails dayTaskId={item.dayTaskId} />}
                {item.dayTaskId && <TaskGridVisibilityRow dayTaskId={item.dayTaskId} onHide={onClose} />}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[13px] font-bold text-ink">
                    <Clock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-ink-soft)]" aria-hidden="true" /><span>وقت البداية</span>
                  </div>
                  <TimeScrubber startMin={startMin} language={language} conflict={conflict.hasConflict} busy={busySpans} locked={lockedSpans} onChange={setStartMin} />
                </div>
                {!point && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[13px] font-bold text-ink">
                      <Timer strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-ink-soft)]" aria-hidden="true" /><span>المدة</span>
                    </div>
                    <DurationBar value={durationMin} startMin={startMin} language={language} onChange={setDurationMin} />
                  </div>
                )}
                {item.habit && onToggleHabitLockMerge && (
                  <LockMergeToggle compact locked={Boolean(liveHabit?.lockMerge)} disabled={isSaving} onChange={() => onToggleHabitLockMerge(item.habit!.id)} />
                )}
                <BlockEditorFooter
                  key={item.id} item={shown} language={language} isSaving={isSaving} futureDay={futureDay} reminder={reminder}
                  detachesMagnet={willDetachHabitMagnet(shown, startMin, liveHabit)}
                  conflict={conflict} ripplePresets={ripplePresets} onApplySuggested={applySuggestedTime} onClose={onClose}
                  // A point keeps duration 0; exactSlot and the DayTask patch leave its stored length unset.
                  onSave={(scope) => {
                    if (shouldSkipHabitSave(shown, { startMin, durationMin, scope })) { onClose(); return; }
                    void onSave(shown, { startMin, durationMin, scope });
                  }}
                  onRippleShiftFollowing={onRippleShiftFollowing} onDeleteEvent={onDeleteEvent}
                  onMoveToUnplaced={onMoveToUnplaced} onDeleteDayTask={onDeleteDayTask}
                />
              </>
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
