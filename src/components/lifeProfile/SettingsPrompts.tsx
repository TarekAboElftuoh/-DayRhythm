import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';

// Portaled to <body>, outside the drawer's transform; pointer-events-auto because modal drawers disable them.
const primary = 'flex-1 min-h-[44px] rounded-xl bg-[var(--dr-aqua)] text-black text-xs font-bold hover:bg-[var(--dr-aqua-strong)] cursor-pointer';
const secondary = 'flex-1 min-h-[44px] rounded-xl border border-white/[0.08] bg-[var(--bg-surface)] text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer';

/** Viewport-pinned Save/Cancel, reachable at any scroll position. */
export const SettingsDirtyBar: React.FC<{
  show: boolean;
  onCancel: () => void;
  onSave: () => void;
}> = ({ show, onCancel, onSave }) =>
  createPortal(
    <AnimatePresence>
      {show && (
        <m.div
          key="settings-dirty-bar"
          dir="rtl"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="pointer-events-auto fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto max-w-md flex items-center gap-2 rounded-2xl border border-[#7FFFD4]/40 bg-black/80 backdrop-blur-xl p-2 shadow-[0_8px_30px_rgba(0,0,0,0.6)]"
        >
          <button type="button" onClick={onCancel} className={secondary}>إلغاء</button>
          <button type="button" onClick={onSave} className={primary}>حفظ</button>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );

/** Asked on close while dirty: nothing is saved without a choice. */
export const SettingsClosePrompt: React.FC<{
  onSave: () => void;
  onDiscard: () => void;
  onKeepEditing: () => void;
}> = ({ onSave, onDiscard, onKeepEditing }) =>
  createPortal(
    <div
      dir="rtl"
      role="alertdialog"
      aria-modal="true"
      aria-label="تغييرات غير محفوظة"
      className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onKeepEditing(); }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/[0.08] bg-[#18181B] p-4 space-y-3">
        <p className="text-sm font-bold text-white">فيه تغييرات لسه ما اتحفظتش</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onSave} className={primary}>حفظ</button>
          <button type="button" onClick={onDiscard} className={secondary}>تجاهل التغييرات</button>
        </div>
        <button type="button" onClick={onKeepEditing} className="w-full min-h-[36px] text-xs text-zinc-400 hover:text-white cursor-pointer">
          متابعة التعديل
        </button>
      </div>
    </div>,
    document.body
  );
