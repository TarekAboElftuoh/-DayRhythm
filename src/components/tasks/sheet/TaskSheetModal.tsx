import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ListTodo, Pin } from 'lucide-react';
import type { AnchorLike } from '../../../engines/rhythm/dayTaskTimeline';
import type { PrayerAnchorContext } from '../../../engines/rhythm/prayerAnchorResolver';
import { useAutoEmoji } from '../../../hooks/useAutoEmoji';
import { isAndroidNative } from '../../../services/androidPermissions';
import { refineSavedEmoji } from '../../../services/gemini/eventEmoji';
import { haptic } from '../../../services/hapticBridge';
import { requestPinAndroidWidget } from '../../../services/widgetDeepLinkBus';
import type { DayTask } from '../../../types/rhythm/dayTask';
import { TITLE_ICON } from '../../ui/choiceStyles';
import { GlassButton } from '../../ui/GlassButton';
import { ModalCloseButton } from '../../ui/ModalCloseButton';
import { sheetPanel, sheetTitle } from '../../ui/sheetTokens';
import { PcModalFrame } from '../../ui/PcModalFrame';
import { ArmedDeleteButton } from '../ArmedDeleteButton';
import type { BusySpan } from '../taskScrub';
import { draftFromTask, emptyDraft, type TaskSheetDraft, type TaskSheetSeed } from '../taskSheetDraft';
import { useTaskSheetDraft } from '../useTaskSheetDraft';
import { DurationTray } from './DurationTray';
import { ListTray } from './ListTray';
import { NotesTray } from './NotesTray';
import { RepeatTray } from './RepeatTray';
import { SubtasksTray } from './SubtasksTray';
import { TaskSheetPillBar, type TaskSheetTrayId } from './TaskSheetPillBar';
import { TaskSheetTitleRow } from './TaskSheetTitleRow';
import { WhenTray } from './WhenTray';
import { taskSheetTokens } from './taskSheetTokens';

export interface TaskSheetModalProps {
  isOpen: boolean;
  focusSchedule?: boolean;
  /** Absent/null = Add mode; DayTask = Edit mode. */
  task?: DayTask | null;
  seed?: TaskSheetSeed;
  lists: string[];
  dates: string[];
  todayIso: string;
  anchors?: AnchorLike[];
  prayerCtx?: PrayerAnchorContext;
  busy?: BusySpan[];
  onClose: () => void;
  onCreate: (task: DayTask) => void;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onDelete?: (task: DayTask) => void;
  onAddList?: (name: string) => void;
}

const snapshot = (draft: TaskSheetDraft) => JSON.stringify({ ...draft, prayerAnchor: draft.prayerAnchor ?? undefined });

/** Unified Add/Edit Task Sheet hosted inside a single PcModalFrame. */
export const TaskSheetModal: React.FC<TaskSheetModalProps> = ({
  isOpen, task, seed, lists, dates, todayIso, anchors, prayerCtx, busy, focusSchedule,
  onClose, onCreate, onPatch, onDelete, onAddList,
}) => {
  const { draft, isEdit, update, setDate, setTime, setPrayerAnchor, setRecurrence, dismissEmoji, planSave } =
    useTaskSheetDraft({ isOpen, task, lists, todayIso, seed });
  const [tray, setTray] = useState<TaskSheetTrayId | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const initial = useRef('');
  const body = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const autoActive = isOpen && !isEdit && !draft.emoji && !draft.emojiDismissed;
  const { emoji: autoEmoji, dismiss: dismissAuto } = useAutoEmoji(draft.title, { active: autoActive });
  const shownEmoji = draft.emojiDismissed ? '' : (draft.emoji || (!isEdit ? autoEmoji : ''));

  // Match the draft session. Changes from sync must not move the comparison baseline.
  useEffect(() => {
    setTray(null);
    setConfirmDiscard(false);
    returnFocus.current = null;
    if (!isOpen) return;
    initial.current = snapshot(task ? draftFromTask(task) : emptyDraft(lists, seed));
    if (focusSchedule) body.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true });
  }, [isOpen, task?.id, seed?.scheduledDate, seed?.scheduledTime]);

  useLayoutEffect(() => {
    if (confirmDiscard || !isOpen || !returnFocus.current) return;
    const prev = returnFocus.current;
    returnFocus.current = null;
    if (prev.isConnected && prev !== document.body) prev.focus({ preventScroll: true });
    else body.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [confirmDiscard, isOpen]);

  const requestClose = () => {
    if (confirmDiscard) { setConfirmDiscard(false); return; }
    // List and subtask inputs keep unsubmitted text outside the sheet draft.
    const pending = body.current?.querySelectorAll<HTMLInputElement>(
      ':scope > div input:is([data-esc-local],[enterkeyhint="done"])',
    );
    const pendingText = Array.from(pending ?? []).some((input) => input.value.trim());
    if (!pendingText && snapshot(draft) === initial.current) { onClose(); return; }
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirmDiscard(true);
  };

  const toggleTray = (id: TaskSheetTrayId) => {
    haptic('tick');
    setTray((cur) => (cur === id ? null : id));
  };

  const handleSave = () => {
    const plan = planSave(isEdit ? undefined : (autoEmoji || undefined));
    if (plan.kind === 'invalid') return;
    if (plan.kind === 'create') {
      onCreate(plan.task);
      void refineSavedEmoji(plan.task.title, plan.task.emoji ?? '', (emoji) => onPatch(plan.task.id, { emoji }));
      haptic('click');
      onClose();
      return;
    }
    if (plan.kind === 'patch' && task) {
      onPatch(task.id, plan.changes);
      haptic('click');
    }
    onClose();
  };

  const heading = isEdit ? 'تعديل المهمة' : 'إضافة مهمة';

  return (
    <PcModalFrame
      isOpen={isOpen} dir="rtl" ariaLabel={heading}
      onClose={requestClose} onEscape={requestClose} onBack={requestClose}
      backdropClassName={taskSheetTokens.backdrop} panelClassName={sheetPanel}
    >
      <div className={`${taskSheetTokens.handle} sun:bg-track`} aria-hidden="true" />

      <header inert={confirmDiscard} className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-1 sm:px-4">
        <h2 className={`${sheetTitle} flex items-center gap-2.5 py-2`}>
          <ListTodo strokeWidth={1.75} className={TITLE_ICON} aria-hidden="true" />
          {heading}
        </h2>
        <ModalCloseButton onClose={requestClose} />
      </header>

      <div ref={body} data-task-editor-overlay="" inert={confirmDiscard} className={taskSheetTokens.body}>
        <section className="py-3">
          <TaskSheetTitleRow
            title={draft.title}
            onTitleChange={(title) => update({ title })}
            onSubmit={handleSave}
            isEdit={isEdit}
            shownEmoji={shownEmoji}
            onEmojiChange={(emoji) => update({ emoji, emojiDismissed: false })}
            onDismissEmoji={() => { dismissAuto(); dismissEmoji(); }}
            priority={draft.priority}
            onPriorityChange={(priority) => update({ priority })}
          />
        </section>

        <WhenTray
          id={task ? `sheet-edit-${task.id}` : 'sheet-add'}
          dates={dates}
          scheduledDate={draft.scheduledDate}
          scheduledTime={draft.scheduledTime}
          prayerAnchor={draft.prayerAnchor}
          prayerCtx={prayerCtx}
          allowOverlap={draft.allowOverlap}
          gridVisibility={draft.gridVisibility}
          todayIso={todayIso}
          editingTaskId={task?.id}
          anchors={anchors}
          busy={busy}
          onDateChange={setDate}
          onTimeChange={setTime}
          onPrayerAnchorChange={setPrayerAnchor}
          onAllowOverlapChange={(allowOverlap) => update({ allowOverlap })}
          onGridVisibilityChange={(gridVisibility) => update({ gridVisibility })}
        />

        <TaskSheetPillBar
          tray={tray} onToggleTray={toggleTray} durationMin={draft.durationMin}
          listId={draft.listId} hasRecurrence={Boolean(draft.recurrence)}
          dueDate={draft.dueDate} todayIso={todayIso} onDueDateChange={(dueDate) => update({ dueDate })}
          hasNotes={draft.notes.trim().length > 0} subtasksCount={draft.subtasks.length}
        />

        {tray === 'duration' && <DurationTray value={draft.durationMin} onChange={(durationMin) => update({ durationMin })} />}
        {tray === 'list' && <ListTray lists={lists} value={draft.listId} onChange={(listId) => update({ listId })} onAddList={onAddList} />}
        {tray === 'repeat' && (
          <RepeatTray
            value={draft.recurrence}
            onChange={setRecurrence}
            anchorIso={draft.dueDate ?? (draft.scheduledDate || todayIso)}
            todayIso={todayIso}
          />
        )}

        <NotesTray value={draft.notes} open={tray === 'notes'} onChange={(notes) => update({ notes })} />
        <SubtasksTray subtasks={draft.subtasks} open={tray === 'subtasks'} onChange={(subtasks) => update({ subtasks })} />
      </div>

      {confirmDiscard ? (
        <div role="alertdialog" aria-label="تجاهل التغييرات غير المحفوظة؟" className={taskSheetTokens.footer}>
          <p className="w-full dr-phone-body text-sm font-medium">تجاهل التغييرات غير المحفوظة؟</p>
          <button type="button" autoFocus className={`${taskSheetTokens.chipOn} flex-1`} onClick={requestClose}>
            متابعة التعديل
          </button>
          <button type="button" className={taskSheetTokens.chip} onClick={onClose}>تجاهل التغييرات</button>
        </div>
      ) : (
        <div className={taskSheetTokens.footer}>
          <GlassButton variant="primary" onClick={handleSave} disabled={!draft.title.trim()} className="flex-1 text-[15px]">
            {isEdit ? 'حفظ' : 'إضافة'}
          </GlassButton>
          {isEdit && task && isAndroidNative() && (
            <button
              type="button"
              onClick={() => {
                haptic('tick');
                requestPinAndroidWidget('tasks', task.id);
              }}
              className={`${taskSheetTokens.chip} sun:hover:bg-veil/5`}
              aria-label="تثبيت المهمة على الشاشة الرئيسية"
              title="تثبيت المهمة على الشاشة الرئيسية"
            >
              <Pin strokeWidth={1.75} className="w-4 h-4" />
            </button>
          )}
          {isEdit && task && onDelete && <ArmedDeleteButton label="حذف المهمة" onConfirm={() => onDelete(task)} />}
        </div>
      )}
    </PcModalFrame>
  );
};
