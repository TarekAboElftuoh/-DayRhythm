import React from 'react';
import { CheckSquare, X } from 'lucide-react';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import { useAutoEmoji } from '../../hooks/useAutoEmoji';
import { haptic } from '../../services/hapticBridge';
import type { DayTask } from '../../types/rhythm/dayTask';
import { EventSheetFooter } from '../eventSheet/EventSheetFooter';
import { EventSheetLayout } from '../eventSheet/EventSheetLayout';
import { eventSheetTokens } from '../eventSheet/eventSheetTokens';
import { GlassButton } from '../ui/GlassButton';
import { PcModalFrame } from '../ui/PcModalFrame';
import { ComposerPills } from './ComposerPills';
import { SubtaskList } from './SubtaskList';
import type { BusySpan } from './taskScrub';
import { useAddTaskDraft } from './useAddTaskDraft';

export interface AddTaskSheetProps {
  isOpen: boolean;
  onClose: () => void;
  lists: string[];
  dates: string[];
  todayIso: string;
  onSubmit: (task: DayTask) => void;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
}

/** Focused sheet for creating a DayTask from the dynamic + مهمة header CTA. */
export const AddTaskSheet: React.FC<AddTaskSheetProps> = ({
  isOpen, onClose, lists, dates, todayIso, onSubmit, anchors, busy,
}) => {
  const draft = useAddTaskDraft({ isOpen, lists, todayIso });
  const { emoji, dismiss } = useAutoEmoji(draft.title, { active: isOpen });

  const submit = () => {
    const task = draft.buildTask(emoji);
    if (!task) return;
    onSubmit(task);
    haptic('click');
    draft.reset();
    onClose();
  };

  return (
    <PcModalFrame
      isOpen={isOpen}
      ariaLabel="إضافة مهمة"
      onClose={onClose}
      onEscape={onClose}
      onBack={onClose}
      backdropClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-0 sm:p-4"
      panelClassName="w-full max-w-md"
    >
      <EventSheetLayout
        titleId="add-task-sheet-title"
        header={
          <div className="flex items-center justify-between gap-2">
            <h3 id="add-task-sheet-title" className="flex items-center gap-2 text-sm font-bold text-white">
              <CheckSquare strokeWidth={1.75} className="h-4 w-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
              <span>إضافة مهمة</span>
            </h3>
            <GlassButton variant="ghost" size="icon" onClick={onClose} aria-label="إغلاق">
              <X strokeWidth={1.75} className="h-4 w-4" />
            </GlassButton>
          </div>
        }
        footer={
          <EventSheetFooter
            primaryLabel="إضافة المهمة"
            onPrimary={submit}
            disabled={!draft.title.trim()}
            onCancel={onClose}
            cancelLabel="إلغاء"
          />
        }
      >
        <div className={`${eventSheetTokens.rail} space-y-3`}>
          <div className="flex items-center gap-2">
            {emoji && (
              <button
                type="button"
                onClick={dismiss}
                aria-label="إزالة الإيموجي"
                title="إزالة الإيموجي"
                className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-[#18181B] text-lg leading-none"
              >
                {emoji}
              </button>
            )}
            <input
              type="text"
              value={draft.title}
              onChange={(e) => draft.setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && draft.title.trim()) {
                  e.preventDefault();
                  submit();
                }
              }}
              autoFocus
              placeholder="عنوان المهمة..."
              aria-label="عنوان المهمة"
              enterKeyHint="done"
              className={`${eventSheetTokens.field} min-w-0 flex-1`}
            />
          </div>

          <ComposerPills
            value={draft.fields}
            onChange={draft.changeFields}
            lists={lists}
            dates={dates}
            todayIso={todayIso}
            anchors={anchors}
            busy={busy}
          />

          <div className="space-y-1.5">
            <p className={eventSheetTokens.hint}>المهام الفرعية</p>
            <SubtaskList subtasks={draft.subtasks} onChange={draft.setSubtasks} />
          </div>
        </div>
      </EventSheetLayout>
    </PcModalFrame>
  );
};
