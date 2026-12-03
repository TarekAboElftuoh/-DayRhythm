import React, { useState } from 'react';
import { Check, Eye, EyeOff, Key, Loader2, X } from 'lucide-react';
import { PcModalFrame } from '../ui/PcModalFrame';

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
}) => {
  const [showApiKeyPlain, setShowApiKeyPlain] = useState(false);

  return (
    <PcModalFrame
      isOpen={open}
      onClose={onClose}
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      panelClassName="w-full max-w-lg rounded-2xl border glass-elevated p-5 sm:p-6 text-zinc-100 space-y-4"
    >
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-2">
            <Key strokeWidth={1.75} className="w-5 h-5 text-[var(--dr-aqua)]" />
            <h3 className="text-base font-bold text-white">إعدادات مفتاح Google Gemini API</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer rounded-xl"
            aria-label="إغلاق"
          >
            <X strokeWidth={1.75} className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-zinc-300 leading-relaxed">
          يتصل الشات مباشرة بـ Google Gemini API من جانب العميل (Client-Side) بدون الحاجة لأي خادم وسيط.
          المفتاح الافتراضي مهيأ وجاهز للعمل فوراً، ويمكنك استبداله وحفظ مفتاحك الخاص في{' '}
          <code className="bg-[var(--bg-surface)] px-1.5 py-0.5 rounded text-[var(--dr-aqua)]">localStorage</code> على هذا الجهاز.
        </p>

        <div className="space-y-1.5">
          <label className="text-xs text-zinc-400 flex items-center justify-between">
            <span>مفتاح Gemini API:</span>
            <button
              type="button"
              onClick={() => setShowApiKeyPlain((v) => !v)}
              className="text-xs text-[var(--dr-aqua)] hover:underline flex items-center gap-1 cursor-pointer"
            >
              {showApiKeyPlain ? <EyeOff strokeWidth={1.75} className="w-4 h-4" /> : <Eye strokeWidth={1.75} className="w-4 h-4" />}
              <span>{showApiKeyPlain ? 'إخفاء' : 'إظهار'}</span>
            </button>
          </label>
          <input
            type={showApiKeyPlain ? 'text' : 'password'}
            dir="ltr"
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            placeholder="AQ... أو AIza..."
            className="w-full min-h-[44px] rounded-xl border border-white/[0.08] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)] focus:outline-none font-mono-tabular"
          />
        </div>

        {keySaveMessage && (
          <div
            className={`p-2.5 rounded-xl text-xs leading-relaxed ${
              keySaveMessage.startsWith('✓') || keySaveMessage.includes('بنجاح')
                ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200'
                : 'bg-rose-500/15 border border-rose-500/30 text-rose-200'
            }`}
          >
            {keySaveMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={onResetApiKey}
            disabled={isProbingKey}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-white/[0.06] bg-[var(--bg-surface)] text-zinc-300 hover:text-white text-xs cursor-pointer font-medium disabled:opacity-50"
          >
            استعادة المفتاح الافتراضي
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onProbe}
              disabled={isProbingKey}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[#7FFFD4]/30 text-[var(--dr-aqua)] hover:bg-[#7FFFD4]/10 text-xs cursor-pointer font-medium disabled:opacity-50"
            >
              فحص الاتصال
            </button>
            <button
              type="button"
              onClick={onSaveApiKey}
              disabled={isProbingKey}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--dr-aqua)] text-black font-bold text-xs hover:bg-[var(--dr-aqua-strong)] cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {isProbingKey ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" /> : <Check strokeWidth={1.75} className="w-4 h-4" />}
              <span>حفظ في المتصفح</span>
            </button>
          </div>
        </div>
    </PcModalFrame>
  );
};
