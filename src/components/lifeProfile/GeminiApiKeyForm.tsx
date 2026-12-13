import React, { useState } from 'react';
import { Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

export interface GeminiApiKeyFormProps {
  apiKeyDraft: string;
  setApiKeyDraft: (val: string) => void;
  feedback: string | null;
  feedbackTone?: 'ok' | 'error';
  isBusy: boolean;
  onSave: () => void;
  onReset: () => void;
  onTest: () => void;
}

const isPositiveFeedback = (msg: string) =>
  (msg.includes('بنجاح') || msg.includes('جاهز') || msg.includes('استعادة')) &&
  !msg.includes('تعذر');

const cleanFeedbackCopy = (msg: string) =>
  msg.replace(/^✓\s*|\s*✓$/g, '').replace(/[.!]+$/g, '').trim();

/** Shared Gemini API key editor used by both Settings and the Assistant modal. */
export const GeminiApiKeyForm: React.FC<GeminiApiKeyFormProps> = ({
  apiKeyDraft,
  setApiKeyDraft,
  feedback,
  feedbackTone,
  isBusy,
  onSave,
  onReset,
  onTest,
}) => {
  const [showPlain, setShowPlain] = useState(false);
  const isOk = feedback ? (feedbackTone ? feedbackTone === 'ok' : isPositiveFeedback(feedback)) : false;

  return (
    <div className="space-y-3 text-xs text-start">
      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
        يعمل المفتاح الافتراضي تلقائياً، ويمكنك حفظ مفتاحك الخاص على هذا الجهاز
      </p>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="font-medium text-[var(--text-primary)]">
            مفتاح <bdi dir="ltr">API</bdi>
          </span>
          <button
            type="button"
            onClick={() => setShowPlain((v) => !v)}
            className="min-h-[44px] px-2 text-xs text-[var(--dr-aqua)] hover:underline flex items-center gap-1 cursor-pointer"
          >
            {showPlain ? <EyeOff strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" /> : <Eye strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />}
            <span>{showPlain ? 'إخفاء' : 'إظهار'}</span>
          </button>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type={showPlain ? 'text' : 'password'}
            dir="ltr"
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            placeholder="AIza..."
            aria-label="مفتاح Gemini API"
            className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] font-mono-tabular text-xs focus:outline-none focus:border-[var(--dr-aqua)]"
          />
          <GlassButton
            variant="primary"
            size="md"
            onClick={onSave}
            disabled={isBusy}
            className="text-xs whitespace-nowrap shrink-0"
          >
            {isBusy ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Check strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />}
            <span>{isBusy ? 'جارٍ الحفظ...' : 'حفظ المفتاح'}</span>
          </GlassButton>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3 rounded-xl text-xs leading-relaxed ${
            isOk
              ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 [html.theme-sun_&]:text-emerald-800'
              : 'bg-rose-500/15 border border-rose-500/30 text-rose-200 [html.theme-sun_&]:text-rose-800'
          }`}
        >
          {cleanFeedbackCopy(feedback)}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] text-xs">
        <button
          type="button"
          onClick={onReset}
          disabled={isBusy}
          className="min-h-[44px] px-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer underline text-xs disabled:opacity-50 transition-colors"
        >
          استعادة الافتراضي
        </button>
        <button
          type="button"
          onClick={onTest}
          disabled={isBusy}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--dr-aqua)]/30 text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/10 cursor-pointer text-xs disabled:opacity-50 transition-colors"
        >
          {isBusy ? 'جارٍ الفحص...' : 'فحص الاتصال'}
        </button>
      </div>
    </div>
  );
};
