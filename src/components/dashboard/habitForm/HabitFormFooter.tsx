import React, { useEffect, useRef, useState } from 'react';
import { m, type MotionValue } from 'framer-motion';
import { GlassButton } from '../../ui/GlassButton';

interface HabitFormFooterProps {
  isEditing: boolean;
  canSave: boolean;
  holdProgress: MotionValue<number>;
  onSaveTap: () => void;
  onSaveHoldStart: () => void;
  onSaveHoldEnd: () => void;
  /** Explicit twin of the 450ms hold: saves as مؤجلة. */
  onSaveDeferred: () => void;
  onCancel: () => void;
  onDelete?: () => void;
  /** PC only: sits under the controls column, outside the scroll area. */
  aside?: React.ReactNode;
}

const CONFIRM_RESET_MS = 4000;

export const HabitFormFooter: React.FC<HabitFormFooterProps> = ({
  isEditing,
  canSave,
  holdProgress,
  onSaveTap,
  onSaveHoldStart,
  onSaveHoldEnd,
  onSaveDeferred,
  onCancel,
  onDelete,
  aside,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
  }, []);

  const handleDeleteClick = () => {
    if (!onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => {
        resetTimer.current = null;
        setConfirmDelete(false);
      }, CONFIRM_RESET_MS);
      return;
    }
    if (resetTimer.current !== null) {
      window.clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
    setConfirmDelete(false);
    onDelete();
  };

  return (
    <div dir="rtl" className="shrink-0 flex flex-wrap items-center gap-2 border-t border-[var(--dr-modal-footer-border)] bg-[var(--dr-modal-footer-surface)] pt-3 pb-3 sm:pb-0">
      <GlassButton
        variant="primary"
        size="md"
        disabled={!canSave}
        onPointerDown={onSaveHoldStart}
        onPointerUp={onSaveHoldEnd}
        onPointerLeave={onSaveHoldEnd}
        onPointerCancel={onSaveHoldEnd}
        onClick={onSaveTap}
        className="relative flex-1 min-w-[140px] min-h-[44px] py-2 text-sm sm:text-xs font-semibold"
        style={{ touchAction: 'none' }}
      >
        <span className="inline-flex items-center justify-center gap-2">
          {isEditing ? 'حفظ التعديل' : 'حفظ العادة'}
          <svg className="w-4 h-4 -rotate-90" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
            <m.circle
              cx="12"
              cy="12"
              r="9"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              pathLength={holdProgress}
            />
          </svg>
        </span>
      </GlassButton>
      <GlassButton
        variant="default"
        size="md"
        disabled={!canSave}
        onClick={onSaveDeferred}
        className="min-h-[44px] py-2 px-3 text-sm sm:text-xs font-medium"
      >
        حفظ كمؤجلة
      </GlassButton>
      {isEditing && onDelete && (
        <GlassButton
          variant="danger"
          size="md"
          onClick={handleDeleteClick}
          className={`min-h-[44px] py-2 px-3 text-sm sm:text-xs font-medium ${
            confirmDelete ? 'ring-1 ring-[var(--dr-danger)]/60 font-semibold' : ''
          }`}
        >
          {confirmDelete ? 'تأكيد الحذف' : 'حذف'}
        </GlassButton>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="min-h-[44px] py-2 px-4 rounded-xl border border-[var(--dr-hairline)] bg-[var(--bg-surface)] text-sm sm:text-xs text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/40 transition-colors cursor-pointer"
      >
        إلغاء
      </button>
      {aside && <div className="hidden lg:block lg:w-[clamp(260px,32%,360px)] shrink-0">{aside}</div>}
    </div>
  );
};
