import React, { useCallback, useState } from 'react';
import { Drawer } from 'vaul';
import { useBackPressHandler } from '../../../utils/useBackPressHandler';
import { HabitReveal } from '../../dashboard/HabitReveal';
import { useSheetSweep } from '../../timeline/useSheetSweep';
import { ModalCloseButton } from '../../ui/ModalCloseButton';
import { sheetTitle } from '../../ui/sheetTokens';
import { StyleAliasStep } from './StyleAliasStep';
import { VoiceEnrollStep } from './VoiceEnrollStep';

export interface AiOnboardingSheetProps {
  open: boolean;
  voiceAvailable: boolean;
  onClose: () => void;
}

/**
 * Voice, then style. The caller keys each open, so closing never swaps the step on screen. A vaul drawer, because Settings on the phone is one: a plain
 * portal would lose focus and taps to it. The third step (test ring) has no bridge op yet.
 */
export const AiOnboardingSheet: React.FC<AiOnboardingSheetProps> = ({ open, voiceAvailable, onClose }) => {
  // The drawer mounts its content after the first effects, so the sweep waits for the node.
  const [attached, setAttached] = useState(false);
  const panelRef = useSheetSweep(open && attached);
  const setPanel = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    setAttached(Boolean(node));
  }, [panelRef]);
  const [step, setStep] = useState<'voice' | 'style'>('voice');
  useBackPressHandler(open, onClose, 'modal');

  return (
    <Drawer.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }} direction="bottom">
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[var(--backdrop-scrim)]" />
        <Drawer.Content
          ref={setPanel}
          data-sweep-scope="modal"
          dir="rtl"
          aria-describedby={undefined}
          aria-modal="true"
          className="fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] z-50 mx-auto flex max-h-[calc(92dvh-8px-env(safe-area-inset-top)-env(safe-area-inset-bottom)-var(--dr-alert-space,0px))] max-w-md flex-col overflow-hidden rounded-[28px] border border-hairline bg-[var(--dr-modal-surface)] text-ink outline-none"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-2">
            <Drawer.Title className={sheetTitle}>{step === 'voice' ? 'بصمة صوتك' : 'أسلوبك واختصاراتك'}</Drawer.Title>
            <ModalCloseButton onClose={onClose} />
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            <HabitReveal>
              {step === 'voice' && <VoiceEnrollStep available={voiceAvailable} onNext={() => setStep('style')} />}
            </HabitReveal>
            <HabitReveal>{step === 'style' && <StyleAliasStep onDone={onClose} />}</HabitReveal>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
};
