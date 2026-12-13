import React, { useEffect, useState } from 'react';
import { Key } from 'lucide-react';
import {
  checkGeminiStatus,
  getGeminiApiKey,
  resetGeminiApiKey,
  setGeminiApiKey,
} from '../../services/geminiClient';
import { GeminiApiKeyForm, type GeminiApiKeyFormProps } from './GeminiApiKeyForm';

export { GeminiApiKeyForm, type GeminiApiKeyFormProps };

export const GeminiApiKeySection: React.FC<{ isOpen: boolean }> = ({ isOpen }) => {
  const [apiKeyInput, setApiKeyInput] = useState(() => getGeminiApiKey());
  const [keyFeedback, setKeyFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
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
        setKeyFeedback({ tone: 'ok', text: `تم حفظ المفتاح والاتصال جاهز (${status.latencyMs}ms)` });
        setTestResult({ ok: true, latencyMs: status.latencyMs });
      } else {
        setKeyFeedback({ tone: 'error', text: status.error || 'حُفظ المفتاح وتعذر الاتصال حالياً' });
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
      setKeyFeedback({ tone: 'ok', text: 'تمت استعادة المفتاح الافتراضي' });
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
    <section className="glass-card rounded-2xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] p-4 space-y-3 text-xs text-[var(--text-primary)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <Key strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
          <span>
            مفتاح <bdi dir="ltr">Gemini API</bdi>
          </span>
        </h3>
        {testResult && (
          <span
            className={`inline-flex items-center gap-2 font-mono-tabular text-xs font-semibold ${
              testResult.ok
                ? 'text-[var(--dr-success)] [html.theme-sun_&]:text-emerald-700'
                : 'text-rose-400 [html.theme-sun_&]:text-rose-700'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${testResult.ok ? 'bg-[var(--dr-success)] [html.theme-sun_&]:bg-emerald-600' : 'bg-rose-500'}`}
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
        feedback={keyFeedback?.text ?? null}
        feedbackTone={keyFeedback?.tone}
        isBusy={isTestingKey}
        onSave={() => void handleSaveGeminiKey()}
        onReset={() => void handleResetGeminiKey()}
        onTest={() => void handleTestGeminiKey()}
      />
    </section>
  );
};
