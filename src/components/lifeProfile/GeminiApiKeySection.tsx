import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Key, Loader2 } from 'lucide-react';
import {
  checkGeminiStatus,
  getGeminiApiKey,
  resetGeminiApiKey,
  setGeminiApiKey,
} from '../../services/geminiClient';
import { GlassButton } from '../ui/GlassButton';

export interface GeminiApiKeyFormProps {
  apiKeyDraft: string;
  setApiKeyDraft: (val: string) => void;
  feedback: string | null;
  isBusy: boolean;
  onSave: () => void;
  onReset: () => void;
  onTest: () => void;
}

const isPositiveFeedback = (msg: string) =>
  msg.startsWith('✓') || msg.includes('بنجاح') || msg.includes('جاهز') || msg.includes('استعادة');

/** Shared Gemini API key editor used by both Settings and the Assistant modal. */
export const GeminiApiKeyForm: React.FC<GeminiApiKeyFormProps> = ({
  apiKeyDraft,
  setApiKeyDraft,
  feedback,
  isBusy,
  onSave,
  onReset,
  onTest,
}) => {
  const [showPlain, setShowPlain] = useState(false);

  return (
    <div className="space-y-3 text-xs">
      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
        يعمل المفتاح الافتراضي تلقائياً، ويمكنك إدخال مفتاحك الخاص وحفظه على هذا الجهاز.
      </p>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span className="font-medium text-[var(--text-primary)]">
            مفتاح <bdi dir="ltr">API</bdi>
          </span>
          <button
            type="button"
            onClick={() => setShowPlain((v) => !v)}
            className="min-h-[44px] px-2 text-xs text-[var(--dr-aqua)] hover:underline flex items-center gap-1 cursor-pointer"
          >
            {showPlain ? <EyeOff strokeWidth={1.75} className="w-4 h-4" /> : <Eye strokeWidth={1.75} className="w-4 h-4" />}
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
            {isBusy ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" /> : <Check strokeWidth={1.75} className="w-4 h-4" />}
            <span>{isBusy ? 'جارٍ الحفظ...' : 'حفظ المفتاح'}</span>
          </GlassButton>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-2.5 rounded-xl text-xs leading-relaxed ${
            isPositiveFeedback(feedback)
              ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 [html.theme-sun_&]:text-emerald-800'
              : 'bg-rose-500/15 border border-rose-500/30 text-rose-200 [html.theme-sun_&]:text-rose-800'
          }`}
        >
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-xs">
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
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--dr-aqua)]/30 text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/10 cursor-pointer text-xs disabled:opacity-50 transition-colors"
        >
          {isBusy ? 'جارٍ الفحص...' : 'فحص الاتصال'}
        </button>
      </div>
    </div>
  );
};

export const GeminiApiKeySection: React.FC<{ isOpen: boolean }> = ({ isOpen }) => {
  const [apiKeyInput, setApiKeyInput] = useState(() => getGeminiApiKey());
  const [keyFeedback, setKeyFeedback] = useState<string | null>(null);
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; latencyMs?: number; error?: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setApiKeyInput(getGeminiApiKey());
      setKeyFeedback(null);
      setTestResult(null);
    }
  }, [isOpen]);

  const handleSaveGeminiKey = async () => {
    setIsTestingKey(true);
    setKeyFeedback(null);
    try {
      const res = setGeminiApiKey(apiKeyInput);
      setApiKeyInput(res.saved);
      window.dispatchEvent(new CustomEvent('dayrhythm:gemini-key-updated'));
      const status = await checkGeminiStatus(true);
      if (status.status === 'online') {
        setKeyFeedback(`تم حفظ المفتاح والاتصال جاهز (${status.latencyMs}ms).`);
        setTestResult({ ok: true, latencyMs: status.latencyMs });
      } else {
        setKeyFeedback(status.error || 'تم حفظ المفتاح، وتعذر الاتصال حالياً.');
        setTestResult({ ok: false, error: status.error || 'غير متصل' });
      }
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleResetGeminiKey = async () => {
    const def = resetGeminiApiKey();
    setApiKeyInput(def);
    window.dispatchEvent(new CustomEvent('dayrhythm:gemini-key-updated'));
    setIsTestingKey(true);
    try {
      const status = await checkGeminiStatus(true);
      setKeyFeedback('تمت استعادة المفتاح الافتراضي.');
      setTestResult(
        status.status === 'online'
          ? { ok: true, latencyMs: status.latencyMs }
          : { ok: false, error: status.error || 'غير متصل' },
      );
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleTestGeminiKey = async () => {
    setIsTestingKey(true);
    setKeyFeedback(null);
    try {
      const status = await checkGeminiStatus(true);
      setTestResult(
        status.status === 'online'
          ? { ok: true, latencyMs: status.latencyMs }
          : { ok: false, error: status.error || 'غير متصل' },
      );
    } finally {
      setIsTestingKey(false);
    }
  };

  return (
    <section className="glass-card rounded-2xl border p-4 space-y-3 text-xs text-[var(--text-primary)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Key strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
          <span>
            مفتاح <bdi dir="ltr">Gemini API</bdi>
          </span>
        </h3>
        {testResult && (
          <span
            className={`inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold ${
              testResult.ok
                ? 'text-[var(--dr-success)]'
                : 'text-rose-400 [html.theme-sun_&]:text-rose-700'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${testResult.ok ? 'bg-[var(--dr-success)]' : 'bg-rose-500'}`}
              aria-hidden="true"
            />
            {testResult.ok ? (
              <span>
                متصل (<bdi dir="ltr">{testResult.latencyMs}ms</bdi>)
              </span>
            ) : (
              <span>{testResult.error}</span>
            )}
          </span>
        )}
      </div>

      <GeminiApiKeyForm
        apiKeyDraft={apiKeyInput}
        setApiKeyDraft={setApiKeyInput}
        feedback={keyFeedback}
        isBusy={isTestingKey}
        onSave={() => void handleSaveGeminiKey()}
        onReset={() => void handleResetGeminiKey()}
        onTest={() => void handleTestGeminiKey()}
      />
    </section>
  );
};
