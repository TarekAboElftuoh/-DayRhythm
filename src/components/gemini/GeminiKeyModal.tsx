import React from 'react';
import { Key } from 'lucide-react';
import { PcModalFrame } from '../ui/PcModalFrame';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { GeminiApiKeyForm } from '../lifeProfile/GeminiApiKeySection';

export const GeminiKeyModal: React.FC<{
  open: boolean;
  apiKeyDraft: string;
  setApiKeyDraft: (val: string) => void;
  keySaveMessage: string | null;
  isProbingKey: boolean;
  onClose: () => void;
  onResetApiKey: () => void;
  onProbe: () => void;
  onSaveApiKey: () => void;
}> = ({
  open,
  apiKeyDraft,
  setApiKeyDraft,
  keySaveMessage,
  isProbingKey,
  onClose,
  onResetApiKey,
  onProbe,
  onSaveApiKey,
}) => (
  <PcModalFrame
    isOpen={open}
    onClose={onClose}
    backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop-scrim)] p-4"
    panelClassName="w-full max-w-lg rounded-2xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--dr-modal-surface)] p-5 sm:p-6 text-[var(--text-primary)] shadow-2xl space-y-4"
  >
    <div className="flex items-center justify-between gap-3 border-b border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] pb-3">
      <div className="flex items-center gap-2">
        <Key strokeWidth={1.75} className="w-5 h-5 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
        <h3 className="text-base font-bold text-[var(--text-primary)]">
          مفتاح <bdi dir="ltr">Gemini API</bdi>
        </h3>
      </div>
      <ModalCloseButton onClose={onClose} />
    </div>

    <GeminiApiKeyForm
      apiKeyDraft={apiKeyDraft}
      setApiKeyDraft={setApiKeyDraft}
      feedback={keySaveMessage}
      isBusy={isProbingKey}
      onSave={onSaveApiKey}
      onReset={onResetApiKey}
      onTest={onProbe}
    />
  </PcModalFrame>
);
