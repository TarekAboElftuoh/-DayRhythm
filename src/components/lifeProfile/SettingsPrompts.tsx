import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { GlassButton } from '../ui/GlassButton';
import { slide, useModalMotion } from '../ui/modalMotion';

// Portaled to <body>, outside the drawer's transform; pointer-events-auto because modal drawers disable them.
const secondary = 'dr-press flex-1 min-h-[44px] rounded-xl border border-hairline bg-[var(--bg-surface)] dr-phone-meta text-xs font-semibold text-[var(--text-muted)] hover:text-ink cursor-pointer';

/** Viewport-pinned Save/Cancel, reachable at any scroll position. */
export const SettingsDirtyBar: React.FC<{
  show: boolean;
  onCancel: () => void;
  onSave: () => void;
}> = ({ show, onCancel, onSave }) => {
  const away = useReducedMotion() ? slide(0) : slide(16, 0.98);
  return createPortal(
    <AnimatePresence>
      {show && (
        <m.div
          key="settings-dirty-bar"
          dir="rtl"
          initial={{ opacity: 0, transform: away }}
          animate={{ opacity: 1, transform: slide(0) }}
          exit={{ opacity: 0, transform: away }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="pointer-events-auto fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+var(--dr-alert-space,0px))] z-[60] mx-auto max-w-md flex items-center gap-2 glass-card rounded-2xl border p-2"
        >
          <button type="button" onClick={onCancel} className={secondary}>إلغاء</button>
          <GlassButton variant="primary" size="md" onClick={onSave} className="flex-1 dr-phone-meta text-xs">حفظ</GlassButton>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

/** Asked on close while dirty: nothing is saved without a choice. */
export const SettingsClosePrompt: React.FC<{
  show: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onKeepEditing: () => void;
}> = ({ show, onSave, onDiscard, onKeepEditing }) => {
  const motion = useModalMotion();
  useEffect(() => {
    if (!show) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onKeepEditing();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [show, onKeepEditing]);
  return createPortal(
    <AnimatePresence>
    {show && <m.div
      key="settings-close-prompt"
      {...motion.backdrop}
      dir="rtl"
      role="alertdialog"
      aria-modal="true"
      aria-label="تغييرات غير محفوظة"
      className="pointer-events-auto fixed inset-0 z-[70] flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onKeepEditing(); }}
    >
      <m.div {...motion.panel} className="w-full max-w-sm rounded-2xl border border-hairline bg-[var(--dr-modal-surface)] p-4 space-y-3">
        <p className="dr-phone-body text-sm font-bold text-ink">لديك تغييرات غير محفوظة</p>
        <div className="flex items-center gap-2">
          <GlassButton variant="primary" size="md" onClick={onSave} className="flex-1 dr-phone-meta text-xs">حفظ</GlassButton>
          <button type="button" onClick={onDiscard} className={secondary}>تجاهل التغييرات</button>
        </div>
        <button type="button" onClick={onKeepEditing} className="dr-press w-full min-h-[44px] dr-phone-meta text-xs text-[var(--text-muted)] hover:text-ink cursor-pointer">
          متابعة التعديل
        </button>
      </m.div>
    </m.div>}
    </AnimatePresence>,
    document.body
  );
};
