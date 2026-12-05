import React, { useEffect, useRef, useState } from 'react';
import { m, type MotionValue } from 'framer-motion';

interface HabitFormFooterProps {
  isEditing: boolean;
  canSave: boolean;
  holdProgress: MotionValue<number>;
  onSaveTap: () => void;
  onSaveHoldStart: () => void;
  onSaveHoldEnd: () => void;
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
    <div dir="rtl" className="shrink-0 flex items-center gap-2 pt-1 pb-[max(12px,env(safe-area-inset-bottom))] sm:pb-0">
      <button
        type="button"
        disabled={!canSave}
        onPointerDown={onSaveHoldStart}
        onPointerUp={onSaveHoldEnd}
        onPointerLeave={onSaveHoldEnd}
        onPointerCancel={onSaveHoldEnd}
        onClick={onSaveTap}
        className="relative flex-1 min-h-[48px] sm:min-h-0 py-2.5 px-4 rounded-xl bg-[var(--dr-aqua)] text-black text-sm sm:text-xs font-bold hover:bg-[var(--dr-aqua-strong)] disabled:opacity-40 cursor-pointer select-none"
        style={{ touchAction: 'none' }}
      >
        <span className="inline-flex items-center justify-center gap-2">
          {isEditing ? 'حفظ التعديل' : 'حفظ العادة'}
          {!isEditing && <span className="text-xs font-medium opacity-70">· مطولاً: مؤجلة</span>}
          <svg className="w-4 h-4 -rotate-90" viewBox="0 0 24 24" aria-hidden>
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
      </button>
      {isEditing && onDelete && (
        <button
          type="button"
          onClick={handleDeleteClick}
          className={`min-h-[48px] sm:min-h-0 py-2.5 px-3 rounded-xl border text-sm sm:text-xs font-medium cursor-pointer transition-colors ${
            confirmDelete
              ? 'border-rose-500 bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
              : 'border-rose-500/35 text-rose-400 hover:bg-rose-500/10'
          }`}
        >
          {confirmDelete ? 'تأكيد الحذف' : 'حذف'}
        </button>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="min-h-[48px] sm:min-h-0 py-2.5 px-4 rounded-xl border border-white/15 bg-black text-sm sm:text-xs text-zinc-300 hover:border-[var(--dr-aqua)]/40 cursor-pointer"
      >
        إلغاء
      </button>
      {aside && <div className="hidden lg:block lg:w-[clamp(260px,32%,360px)] shrink-0">{aside}</div>}
    </div>
  );
};
