import React from 'react';
import { Drawer } from 'vaul';
import { AnimatePresence, m } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { APP_VERSION } from '../../types/dayrhythm';
import { MODAL_TRANSITION } from '../ui/PcModalFrame';

/** Save/Cancel now live in the viewport-pinned dirty bar (LifeProfileModal). */
export const LifeProfileModalFooter: React.FC<{
  onCheckAppUpdates?: () => void;
}> = ({ onCheckAppUpdates }) => (
  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
    <div className="flex items-center gap-2">
      {onCheckAppUpdates && (
        <button
          type="button"
          onClick={onCheckAppUpdates}
          className="min-h-[44px] px-3 py-2 rounded-xl border border-white/[0.06] bg-[var(--bg-surface)] text-xs text-zinc-400 hover:text-[var(--dr-aqua)] hover:border-[#7FFFD4]/40 cursor-pointer"
        >
          فحص التحديثات
        </button>
      )}
      <span className="text-xs font-mono-tabular text-zinc-500/70 select-none px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06]">
        {APP_VERSION}
      </span>
    </div>
  </div>
);

export const LifeProfileModalShell: React.FC<{
  isOpen: boolean;
  isMobileViewport: boolean;
  onClose: () => void;
  renderFormContent: (headerTitle: React.ReactNode, isSheet: boolean) => React.ReactNode;
}> = ({ isOpen, isMobileViewport, onClose, renderFormContent }) => {
  if (isMobileViewport) {
    return (
      <Drawer.Root open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }} direction="bottom">
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md" />
          <Drawer.Content
            dir="rtl"
            aria-describedby={undefined}
            aria-label="الدستور الشخصي وذاكرة Gemini الدائمة"
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl border-t border-x glass-elevated text-zinc-100 outline-none"
          >
            <div className="pt-3 pb-1 flex justify-center shrink-0">
              <Drawer.Handle className="h-1.5 w-11 rounded-full bg-white/20" />
            </div>
            {renderFormContent(
              <Drawer.Title className="text-base font-bold text-white flex items-center gap-2">
                <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <span>الإعدادات والثوابت وذاكرة Gemini</span>
              </Drawer.Title>,
              true
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <m.div
          key="life-profile-backdrop"
          dir="rtl"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={MODAL_TRANSITION}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="الدستور الشخصي وذاكرة Gemini الدائمة"
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <m.div
            key="life-profile-panel"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={MODAL_TRANSITION}
            className="w-full flex items-center justify-center"
          >
            {renderFormContent(
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <span>الإعدادات والثوابت وذاكرة Gemini</span>
              </h2>,
              false
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
};
