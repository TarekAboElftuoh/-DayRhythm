import React, { useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { GlassButton } from '../../ui/GlassButton';
import { haptic } from '../../../services/hapticBridge';

interface HabitFormFooterProps {
  isEditing: boolean;
  canSave: boolean;
  onSaveTap: () => void;
  onSaveDeferred: () => void;
  onDelete?: () => void;
  /** PC only: sits under the controls column, outside the scroll area. */
  aside?: React.ReactNode;
}

const CONFIRM_RESET_MS = 4000;

/** One 44px row: save, save as deferred, and (when editing) a two-tap delete. Closing is the X, backdrop or Back. */
export const HabitFormFooter: React.FC<HabitFormFooterProps> = ({
  isEditing, canSave, onSaveTap, onSaveDeferred, onDelete, aside,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const resetTimer = useRef<number | null>(null);
  const clearTimer = () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    resetTimer.current = null;
  };
  useEffect(() => clearTimer, []);

  const handleDeleteClick = () => {
    if (!onDelete) return;
    clearTimer();
    if (!confirmDelete) {
      setConfirmDelete(true);
      resetTimer.current = window.setTimeout(() => setConfirmDelete(false), CONFIRM_RESET_MS);
      return;
    }
    setConfirmDelete(false);
    onDelete();
  };

  return (
    <div dir="rtl" className="shrink-0 flex items-center gap-2 border-t border-[var(--dr-modal-footer-border)] bg-[var(--dr-modal-footer-surface)] pt-3 pb-3 sm:pb-0">
      <GlassButton
        variant="primary" size="md" disabled={!canSave}
        onClick={() => { haptic('tick'); onSaveTap(); }}
        className="min-h-[44px] min-w-0 flex-1 dr-phone-body text-sm font-semibold"
      >
        {isEditing ? 'حفظ التعديل' : 'حفظ'}
      </GlassButton>
      <GlassButton
        variant="ghost" size="md" disabled={!canSave}
        onClick={() => { haptic('tick'); onSaveDeferred(); }}
        className="min-h-[44px] shrink-0 whitespace-nowrap px-3 dr-phone-body text-sm font-medium"
      >
        مؤجلة
      </GlassButton>
      {isEditing && onDelete && (
        <GlassButton
          variant="danger" size="md" onClick={handleDeleteClick}
          aria-label={confirmDelete ? 'تأكيد الحذف' : 'حذف العادة'}
          className="min-h-[44px] min-w-11 shrink-0 px-3 dr-phone-body text-sm font-semibold"
        >
          {confirmDelete ? 'تأكيد' : <Trash2 strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />}
        </GlassButton>
      )}
      {aside && <div className="hidden lg:block lg:w-[clamp(260px,32%,360px)] shrink-0">{aside}</div>}
    </div>
  );
};
