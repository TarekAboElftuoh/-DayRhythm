import React, { useState } from 'react';
import { CalendarClock, FastForward, Repeat, Trash2, Undo2, Unlink } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { GlassButton } from '../ui/GlassButton';
import { EventConflictBadge } from '../eventSheet/EventConflictBadge';
import { EventDeleteRow } from './EventDeleteRow';
import type { RippleShiftChange } from './timelineRipple';

/** Conflict slot, save/ripple actions, and delete or return-to-tray rows for the block editor. */
export const BlockEditorFooter: React.FC<{
  item: DayTimelinePlacedItem;
  language: AppLanguage;
  isSaving: boolean;
  futureDay?: boolean;
  reminder: boolean;
  detachesMagnet?: boolean;
  conflict: { hasConflict: boolean; warnings: string[]; suggestedTime24: string | null };
  rippleChanges: RippleShiftChange[];
  onApplySuggested: () => void;
  onSave: (scope: 'today' | 'permanent') => void;
  onClose: () => void;
  onRippleShiftFollowing?: (item: DayTimelinePlacedItem, changes: RippleShiftChange[]) => Promise<void> | void;
  onDeleteEvent?: (item: DayTimelinePlacedItem) => void;
  onMoveToUnplaced?: (item: DayTimelinePlacedItem) => Promise<void> | void;
  onDeleteDayTask?: (dayTaskId: string) => void;
}> = ({
  item, language, isSaving, futureDay, reminder, detachesMagnet, conflict, rippleChanges, onApplySuggested, onSave, onClose, onRippleShiftFollowing, onDeleteEvent, onMoveToUnplaced, onDeleteDayTask,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dayTaskId = item.dayTaskId;
  // A tray item is already in the list.
  const canReturn = Boolean(dayTaskId && onMoveToUnplaced && !item.id.startsWith('unplaced_'));
  return (
    <>
      {conflict.hasConflict ? (
        <EventConflictBadge conflict={conflict} language={language} onApplySuggested={onApplySuggested} />
      ) : (
        <div aria-live="polite" className="flex min-h-11 items-center dr-phone-meta text-xs text-[var(--dr-aqua)]">الوقت متاح</div>
      )}

      {item.kind === 'habit' && item.habit ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <GlassButton variant="primary" disabled={isSaving} onClick={() => onSave('today')} className="min-h-[48px]!">
            <CalendarClock strokeWidth={1.75} className="w-4 h-4" />
            <span>{isSaving ? 'جارٍ الحفظ' : futureDay ? 'تطبيق لغدٍ فقط' : 'تطبيق لليوم فقط'}</span>
          </GlassButton>
          <GlassButton
            disabled={isSaving}
            onClick={() => onSave('permanent')}
            className={`min-h-[48px]! ${detachesMagnet ? 'border-amber-400/40 text-amber-200' : ''}`}
          >
            {detachesMagnet ? (
              <Unlink strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <Repeat strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{detachesMagnet ? 'حفظ وفك المغناطيس' : 'تعديل دائم'}</span>
          </GlassButton>
        </div>
      ) : (
        <GlassButton variant="primary" disabled={isSaving} onClick={() => onSave('today')} className="w-full min-h-[48px]!">
          {isSaving ? 'جارٍ الحفظ' : 'حفظ ومزامنة'}
        </GlassButton>
      )}

      {onRippleShiftFollowing && !reminder && (
        <GlassButton
          size="sm" disabled={isSaving || rippleChanges.length === 0}
          onClick={() => { haptic('click'); void onRippleShiftFollowing(item, rippleChanges); }}
          className="w-full min-h-[44px]! font-semibold"
        >
          <FastForward strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" /><span>إزاحة المواعيد التالية <bdi dir="ltr">+15</bdi> د</span>
          {rippleChanges.length > 0 && (
            <span className="rounded-full bg-[var(--dr-aqua)]/15 px-1.5 py-0.5 font-mono-tabular dr-phone-meta text-[11px] text-[var(--dr-aqua)]"><bdi dir="ltr">{rippleChanges.length}</bdi></span>
          )}
        </GlassButton>
      )}

      {dayTaskId && (canReturn || onDeleteDayTask) && (
        <div className="grid grid-cols-2 gap-2">
          {canReturn && (
            <GlassButton size="md" disabled={isSaving} onClick={() => { onClose(); void onMoveToUnplaced?.(item); }} className={`dr-phone-meta text-xs font-semibold ${onDeleteDayTask ? '' : 'col-span-2'}`}>
              <Undo2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" /><span>إعادة إلى القائمة</span>
            </GlassButton>
          )}
          {onDeleteDayTask && (
            <GlassButton
              variant="danger" size="md" disabled={isSaving} aria-pressed={confirmDelete}
              onClick={() => { if (!confirmDelete) { setConfirmDelete(true); return; } onClose(); onDeleteDayTask(dayTaskId); }}
              className={`dr-phone-meta text-xs font-semibold ${canReturn ? '' : 'col-span-2'}`}
            >
              <Trash2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" /><span>{confirmDelete ? 'تأكيد الحذف' : 'حذف المهمة'}</span>
            </GlassButton>
          )}
        </div>
      )}

      {onDeleteEvent && item.kind === 'event' && (item.googleEventId || item.scheduleBlockId) && (
        // Close first: the sheet shares the confirm modal's z-index.
        <EventDeleteRow key={item.id} isGoogle={Boolean(item.googleEventId)} disabled={isSaving} onDelete={() => { onClose(); onDeleteEvent(item); }} />
      )}
    </>
  );
};
