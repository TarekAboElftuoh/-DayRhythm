import React, { useState } from 'react';
import { m } from 'framer-motion';
import { AlertTriangle, CalendarClock, CheckCircle2, FastForward, Repeat, Sparkles, Trash2, Undo2, Unlink } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatTime24To12h } from '../../engines/prayerEngine';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { GlassButton } from '../ui/GlassButton';
import { EventDeleteRow } from './EventDeleteRow';
import type { RippleShiftChange } from './timelineRipple';

const MotionGlassButton = m.create(GlassButton);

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
      {/* Fixed-height slot above the save action: conflict note + magnetic pill, or a free-slot hint. Never resizes the sheet. */}
      <div className="flex h-11 items-center gap-2" aria-live="polite">
        {conflict.hasConflict ? (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-amber-200">
              <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span className="truncate" title={conflict.warnings.join(' · ')}>{conflict.warnings[0] ?? 'تعارض في الوقت'}</span>
            </div>
            {conflict.suggestedTime24 && (
              <MotionGlassButton variant="pill" size="sm" whileTap={{ scale: 0.94 }} onClick={onApplySuggested} className="shrink-0">
                <Sparkles strokeWidth={1.75} className="w-4 h-4" />
                <span>تطبيق المقترح ({formatTime24To12h(conflict.suggestedTime24, language)})</span>
              </MotionGlassButton>
            )}
          </>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-[#7FFFD4]/70">
            <CheckCircle2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" /><span>الوقت فاضي</span>
          </div>
        )}
      </div>

      {item.kind === 'habit' && item.habit ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <GlassButton variant="primary" disabled={isSaving} onClick={() => onSave('today')} className="min-h-[46px]!">
            <CalendarClock strokeWidth={1.75} className="w-4 h-4" />
            <span>{isSaving ? 'جارٍ الحفظ...' : futureDay ? 'تطبيق لغدٍ فقط' : 'تطبيق لليوم فقط'}</span>
          </GlassButton>
          <GlassButton
            disabled={isSaving}
            onClick={() => onSave('permanent')}
            className={`min-h-[46px]! ${detachesMagnet ? 'border-amber-400/40 text-amber-200' : ''}`}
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
        <GlassButton variant="primary" disabled={isSaving} onClick={() => onSave('today')} className="w-full min-h-[46px]!">
          {isSaving ? 'جارٍ الحفظ...' : 'حفظ ومزامنة'}
        </GlassButton>
      )}

      {onRippleShiftFollowing && !reminder && (
        <GlassButton
          size="sm" disabled={isSaving || rippleChanges.length === 0}
          onClick={() => { haptic('click'); void onRippleShiftFollowing(item, rippleChanges); }}
          className="w-full min-h-[44px]! font-semibold"
        >
          <FastForward strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" /><span>إزاحة ما بعده +15د</span>
          {rippleChanges.length > 0 && (
            <span className="rounded-full bg-[#7FFFD4]/15 px-1.5 py-0.5 font-mono-tabular text-[11px] text-[var(--dr-aqua)]">{rippleChanges.length}</span>
          )}
        </GlassButton>
      )}

      {dayTaskId && (canReturn || onDeleteDayTask) && (
        <div className="grid grid-cols-2 gap-2">
          {canReturn && (
            <GlassButton size="md" disabled={isSaving} onClick={() => { onClose(); void onMoveToUnplaced?.(item); }} className={`text-xs font-semibold ${onDeleteDayTask ? '' : 'col-span-2'}`}>
              <Undo2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" /><span>إرجاع للقائمة</span>
            </GlassButton>
          )}
          {onDeleteDayTask && (
            <GlassButton
              variant="danger" size="md" disabled={isSaving} aria-pressed={confirmDelete}
              onClick={() => { if (!confirmDelete) { setConfirmDelete(true); return; } onClose(); onDeleteDayTask(dayTaskId); }}
              className={`text-xs font-semibold ${canReturn ? '' : 'col-span-2'}`}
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
