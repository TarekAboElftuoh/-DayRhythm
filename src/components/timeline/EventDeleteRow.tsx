import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';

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
        <button type="button" disabled={disabled} onClick={onDelete} className="flex-1 min-h-[44px] rounded-xl bg-rose-500 text-white text-xs font-bold hover:bg-rose-600 cursor-pointer disabled:opacity-50">
          تأكيد الحذف
        </button>
        <button type="button" onClick={() => setConfirming(false)} className="min-h-[44px] px-4 rounded-xl border border-white/15 text-xs text-zinc-300 hover:bg-white/10 cursor-pointer">
          إلغاء
        </button>
      </div>
    );
  }
  return (
    <button
      type="button" disabled={disabled} onClick={isGoogle ? onDelete : () => setConfirming(true)}
      className="w-full min-h-[44px] rounded-xl border border-rose-500/30 text-xs font-semibold text-rose-300 hover:bg-rose-500/10 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
    >
      <Trash2 strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
      <span>حذف الموعد</span>
    </button>
  );
};
