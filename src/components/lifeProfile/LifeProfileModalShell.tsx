import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Drawer } from 'vaul';
import { AnimatePresence, m } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { useModalMotion } from '../ui/modalMotion';
import { keepOpenUnlessOverlayTap } from '../travel/constants';
import { useSheetSweep } from '../timeline/useSheetSweep';
import { sheetTitle } from '../ui/sheetTokens';

export const LifeProfileModalShell: React.FC<{
  isOpen: boolean;
  isMobileViewport: boolean;
  /** False while the form is dirty: swipe/overlay then ask instead of closing. */
  dismissible: boolean;
  onClose: () => void;
  renderFormContent: (headerTitle: React.ReactNode, isSheet: boolean) => React.ReactNode;
}> = ({ isOpen, isMobileViewport, dismissible, onClose, renderFormContent }) => {
  // Use the opening viewport for this session, including the closing animation.
  const [session, setSession] = useState({ isOpen, isSheet: isMobileViewport });
  if (session.isOpen !== isOpen) {
    setSession({ isOpen, isSheet: isOpen ? isMobileViewport : session.isSheet });
  }
  const motion = useModalMotion();
  const desktopPanelRef = useSheetSweep(isOpen && !session.isSheet);

  if (session.isSheet) {
    return (
      <Drawer.Root open={isOpen} dismissible={dismissible} onOpenChange={(open) => { if (!open) onClose(); }} direction="bottom">
        <Drawer.Portal>
          <Drawer.Overlay
            className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)]"
            onClick={dismissible ? undefined : onClose}
          />
          <Drawer.Content
            dir="rtl"
            aria-describedby={undefined}
            aria-modal="true"
            onPointerDownOutside={keepOpenUnlessOverlayTap}
            aria-label="الإعدادات والثوابت وذاكرة Gemini"
            className={`bg-[var(--dr-modal-surface)] border-hairline fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] z-50 flex max-h-[calc(92dvh-8px-env(safe-area-inset-bottom)-var(--dr-alert-space,0px))] md:max-w-2xl md:mx-auto flex-col overflow-hidden rounded-[28px] border text-ink outline-none`}
          >
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <Drawer.Handle className="h-1 w-9 rounded-full bg-[var(--text-muted)]/40" />
            </div>
            {renderFormContent(
              <Drawer.Title className={`${sheetTitle} flex items-center gap-2`}>
                <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
                <span>الإعدادات والثوابت وذاكرة <bdi dir="ltr">Gemini</bdi></span>
              </Drawer.Title>,
              true
            )}
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <m.div
          key="life-profile-backdrop"
          dir="rtl"
          {...motion.backdrop}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4 md:pb-[calc(20px+var(--dr-alert-h,0px))]"
          role="dialog"
          aria-modal="true"
          aria-label="الإعدادات والثوابت وذاكرة Gemini"
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <m.div
            key="life-profile-panel"
            ref={desktopPanelRef}
            data-sweep-scope="modal"
            {...motion.panel}
            className="w-full max-w-3xl flex items-center justify-center rounded-2xl overflow-hidden"
          >
            {renderFormContent(
              <h2 className={`${sheetTitle} flex items-center gap-2`}>
                <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
                <span>الإعدادات والثوابت وذاكرة <bdi dir="ltr">Gemini</bdi></span>
              </h2>,
              false
            )}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
