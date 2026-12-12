import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

/**
 * Delete action for an event in the editor sheet. Google events go straight to the app's confirm
 * modal; local ones are confirmed here.
 */
export const EventDeleteRow: React.FC<{ isGoogle: boolean; disabled: boolean; onDelete: () => void }> = ({
  isGoogle, disabled, onDelete,
}) => {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div className="flex items-center gap-2">
        <GlassButton variant="danger" size="md" disabled={disabled} onClick={onDelete} className="flex-1 text-xs font-bold">
          تأكيد الحذف
        </GlassButton>
        <button type="button" onClick={() => setConfirming(false)} className="min-h-[44px] px-4 rounded-xl border border-white/15 text-xs text-zinc-300 hover:bg-white/10 [.aqua-sheet_&]:border-[var(--border-subtle)] [.aqua-sheet_&]:text-[var(--text-muted)] [.aqua-sheet_&]:hover:bg-[var(--accent-primary)]/10 cursor-pointer">
          إلغاء
        </button>
      </div>
    );
  }
  return (
    <GlassButton
      variant="danger"
      size="md"
      disabled={disabled}
      onClick={isGoogle ? onDelete : () => setConfirming(true)}
      className="w-full text-xs font-semibold"
    >
      <Trash2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
      <span>حذف الموعد</span>
    </GlassButton>
  );
};
