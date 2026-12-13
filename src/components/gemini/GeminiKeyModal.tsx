import React from 'react';
import { Key, X } from 'lucide-react';
import { PcModalFrame } from '../ui/PcModalFrame';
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
    backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/[0.82] p-4"
    panelClassName="glass-card w-full max-w-lg rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-5 sm:p-6 text-[var(--text-primary)] space-y-4"
  >
    <div className="flex items-start justify-between gap-3 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] pb-3">
      <div className="flex items-center gap-2">
        <Key strokeWidth={1.75} className="w-5 h-5 text-[var(--dr-aqua)]" />
        <h3 className="text-base font-bold text-[var(--text-primary)]">
          مفتاح <bdi dir="ltr">Gemini API</bdi>
        </h3>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] cursor-pointer rounded-xl transition-colors"
        aria-label="إغلاق"
      >
        <X strokeWidth={1.75} className="w-5 h-5" />
      </button>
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
