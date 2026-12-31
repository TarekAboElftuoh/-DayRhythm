import React, { useState } from 'react';
import { CalendarClock, CircleCheck, Repeat, Trash2, Undo2, Unlink } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { GlassButton } from '../ui/GlassButton';
import { EventConflictBadge } from '../eventSheet/EventConflictBadge';
import { EventDeleteRow } from './EventDeleteRow';
import { RippleShiftRow } from './RippleShiftRow';
import type { RippleShiftPreset } from './timelineRipple';

/** Conflict slot, save/ripple actions, and delete or return-to-tray rows for the block editor. */
export const BlockEditorFooter: React.FC<{
  item: DayTimelinePlacedItem;
  language: AppLanguage;
  isSaving: boolean;
  futureDay?: boolean;
  reminder: boolean;
  detachesMagnet?: boolean;
  conflict: { hasConflict: boolean; warnings: string[]; suggestedTime24: string | null };
  ripplePresets: RippleShiftPreset[];
  onApplySuggested: () => void;
  onSave: (scope: 'today' | 'permanent') => void;
  onClose: () => void;
  onRippleShiftFollowing?: (preset: RippleShiftPreset) => Promise<void> | void;
  onDeleteEvent?: (item: DayTimelinePlacedItem) => void;
  onMoveToUnplaced?: (item: DayTimelinePlacedItem) => Promise<void> | void;
  onDeleteDayTask?: (dayTaskId: string) => void;
}> = ({
  item, language, isSaving, futureDay, reminder, detachesMagnet, conflict, ripplePresets, onApplySuggested, onSave, onClose, onRippleShiftFollowing, onDeleteEvent, onMoveToUnplaced, onDeleteDayTask,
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
        <div aria-live="polite" className="flex min-h-11 items-center gap-2 text-[13px] font-bold text-[var(--dr-ink-on-wash)]">
          <CircleCheck strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />الوقت متاح
        </div>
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
        <GlassButton variant="primary" disabled={isSaving} onClick={() => onSave('today')} className="w-full min-h-[48px]! text-[15px]">
          {isSaving ? 'جارٍ الحفظ' : 'حفظ ومزامنة'}
        </GlassButton>
      )}

      {onRippleShiftFollowing && !reminder && (
        <RippleShiftRow presets={ripplePresets} disabled={isSaving} onShift={(preset) => void onRippleShiftFollowing(preset)} />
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
