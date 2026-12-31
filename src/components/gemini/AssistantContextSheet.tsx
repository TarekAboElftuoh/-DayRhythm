import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { BookOpen } from 'lucide-react';
import type {
  AppLanguage,
  DayTask,
  GeoLocation,
  GoogleCalendarEventItem,
  LifeProfile,
  MemoryItem,
} from '../../types/dayrhythm';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { useSheetSweep } from '../timeline/useSheetSweep';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { MODAL_ENTER, MODAL_EXIT, slide, useModalMotion } from '../ui/modalMotion';
import { sheetHandle, sheetTitle } from '../ui/sheetTokens';
import { liveSettingValuesFromProfile } from '../../ai/memory/memoryConflicts';
import { MemoryChips } from './MemoryChips';
import { TodayGlance } from './TodayGlance';

export interface AssistantContextSheetProps {
  open: boolean;
  onClose: () => void;
  memories: MemoryItem[];
  calendarEvents: GoogleCalendarEventItem[];
  pendingTasks: DayTask[];
  language: AppLanguage;
  activeLocation: GeoLocation;
  lifeProfile: LifeProfile;
  needsAuth: boolean;
  isLoggingIn: boolean;
  loadingEvents: boolean;
  onDeleteMemory: (id: string) => void;
  onOpenLifeProfile: () => void;
  onSignInClick: () => void;
  onRefreshWorkspace: () => Promise<void>;
}

const BACKDROP_CLASS =
  'dr-sheet-backdrop fixed inset-x-0 top-[var(--dr-ime-top,0px)] bottom-[var(--dr-ime-bottom,0px)] z-50 flex items-end justify-center overscroll-contain bg-[var(--backdrop-scrim)] px-2 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] lg:items-stretch lg:justify-end lg:p-4';

const PANEL_CLASS =
  'flex w-full max-w-md max-h-[75dvh] min-h-0 flex-col overflow-hidden rounded-[28px] border border-hairline bg-[var(--dr-modal-surface)] text-ink outline-none lg:h-full lg:max-h-full lg:w-[360px] lg:max-w-[360px] lg:rounded-2xl';

/** Option A overlay panel: portaled bottom sheet on mobile, inline-end drawer on desktop. */
export const AssistantContextSheet: React.FC<AssistantContextSheetProps> = ({
  open,
  onClose,
  memories,
  calendarEvents,
  pendingTasks,
  language,
  activeLocation,
  lifeProfile,
  needsAuth,
  isLoggingIn,
  loadingEvents,
  onDeleteMemory,
  onOpenLifeProfile,
  onSignInClick,
  onRefreshWorkspace,
}) => {
  const reduce = useReducedMotion();
  const motion = useModalMotion();
  const panelRef = useSheetSweep(open);
  const pressOnScrim = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useBackPressHandler(open, onClose, 'sheet');

  useEffect(() => {
    if (!open) return undefined;
    const origin = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (origin instanceof HTMLElement && origin.isConnected) {
        origin.focus({ preventScroll: true });
      }
    };
  }, [open, panelRef]);

  if (typeof document === 'undefined') return null;

  const isDesktop =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(min-width: 1024px)').matches;

  const panelMotion = reduce
    ? motion.sheet
    : isDesktop
      ? {
          initial: { opacity: 0, transform: 'translateX(-24px)' },
          animate: { opacity: 1, transform: 'translateX(0px)', transition: MODAL_ENTER },
          exit: { opacity: 0, transform: 'translateX(-16px)', transition: MODAL_EXIT },
        }
      : {
          initial: { opacity: 0, transform: slide(28) },
          animate: { opacity: 1, transform: slide(0), transition: MODAL_ENTER },
          exit: { opacity: 0, transform: slide(18), transition: MODAL_EXIT },
        };

  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div
          key="assistant-context-backdrop"
          dir="rtl"
          {...motion.backdrop}
          className={BACKDROP_CLASS}
          onPointerDown={(e) => { pressOnScrim.current = e.target === e.currentTarget; }}
          onClick={(e) => { if (pressOnScrim.current && e.target === e.currentTarget) onClose(); }}
        >
          <m.div
            id="assistant-context-sheet"
            ref={panelRef}
            data-sweep-scope="modal"
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="assistant-context-title"
            {...panelMotion}
            className={PANEL_CLASS}
          >
            <div className={`${sheetHandle} lg:hidden`} aria-hidden="true" />
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-2.5">
              <h2 id="assistant-context-title" className={`${sheetTitle} flex min-w-0 items-center gap-2`}>
                <BookOpen strokeWidth={1.75} className="size-[22px] shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
                <span>الذاكرة والنهارده</span>
              </h2>
              <ModalCloseButton onClose={onClose} />
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
              <MemoryChips
                memories={memories}
                liveSettings={liveSettingValuesFromProfile(lifeProfile)}
                onDeleteMemory={onDeleteMemory}
                onOpenLifeProfile={() => {
                  onClose();
                  onOpenLifeProfile();
                }}
              />
              <TodayGlance
                calendarEvents={calendarEvents}
                pendingTasks={pendingTasks}
                language={language}
                activeLocation={activeLocation}
                lifeProfile={lifeProfile}
                needsAuth={needsAuth}
                isLoggingIn={isLoggingIn}
                loadingEvents={loadingEvents}
                onSignInClick={onSignInClick}
                onRefreshWorkspace={onRefreshWorkspace}
              />
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
