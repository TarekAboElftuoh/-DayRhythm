import React, { useContext, useEffect, useState } from 'react';
import { Key } from 'lucide-react';
import {
  checkGeminiStatus,
  getGeminiApiKey,
  resetGeminiApiKey,
  setGeminiApiKey,
} from '../../services/geminiClient';
import { flatSection, sectionTitle, SettingsPaneLabel } from './SettingsCard';
import { GeminiApiKeyForm, type GeminiApiKeyFormProps } from './GeminiApiKeyForm';

export { GeminiApiKeyForm, type GeminiApiKeyFormProps };

export const GeminiApiKeySection: React.FC<{ isOpen: boolean }> = ({ isOpen }) => {
  const pane = useContext(SettingsPaneLabel);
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
    if (!def) {
      setKeyFeedback({ tone: 'error', text: 'تم مسح المفتاح — أضف مفتاح Gemini API لتفعيل المساعد' });
      setTestResult({ ok: false, error: 'لا يوجد مفتاح' });
      return;
    }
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
    <section className={`space-y-3 dr-phone-meta text-xs text-ink ${pane === null ? 'glass-card rounded-2xl border border-hairline p-4' : flatSection}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={`${sectionTitle(pane)} flex items-center gap-2`}>
          <Key strokeWidth={1.75} className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
          <span>
            مفتاح <bdi dir="ltr">Gemini API</bdi>
          </span>
        </h3>
        {testResult && (
          <span
            className={`inline-flex items-center gap-2 font-mono-tabular dr-phone-meta text-xs font-semibold ${
              testResult.ok
                ? 'text-[var(--dr-success)] sun:text-emerald-700'
                : 'text-rose-400 sun:text-rose-700'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${testResult.ok ? 'bg-[var(--dr-success)] sun:bg-emerald-600' : 'bg-rose-500'}`}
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
