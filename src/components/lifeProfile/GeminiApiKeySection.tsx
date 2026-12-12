import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Key } from 'lucide-react';
import {
  checkGeminiStatus,
  getGeminiApiKey,
  resetGeminiApiKey,
  setGeminiApiKey,
} from '../../services/geminiClient';
import { GlassButton } from '../ui/GlassButton';

export const GeminiApiKeySection: React.FC<{ isOpen: boolean }> = ({ isOpen }) => {
  const [apiKeyInput, setApiKeyInput] = useState(() => getGeminiApiKey());
  const [showApiKeyPlain, setShowApiKeyPlain] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<string | null>(null);
  const [isTestingKey, setIsTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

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
        setKeyFeedback(`✓ تم حفظ المفتاح بنجاح! الاتصال بـ Google Gemini جاهز (${status.latencyMs}ms)`);
        setTestResult({ ok: true, text: `🟢 متصل ومستعد (${status.latencyMs}ms)` });
      } else {
        setKeyFeedback(status.error || 'تم حفظ المفتاح، لكن تعذر الاتصال بـ Google حالياً.');
        setTestResult({ ok: false, text: `🔴 ${status.error || 'غير متصل'}` });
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
      setKeyFeedback('تمت استعادة المفتاح الافتراضي الأصلي بنجاح ✓');
      setTestResult({
        ok: status.status === 'online',
        text: status.status === 'online' ? `🟢 متصل بالافتراضي (${status.latencyMs}ms)` : `🔴 ${status.error || 'غير متصل'}`,
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleTestGeminiKey = async () => {
    setIsTestingKey(true);
    setKeyFeedback(null);
    try {
      const status = await checkGeminiStatus(true);
      setTestResult({
        ok: status.status === 'online',
        text: status.status === 'online' ? `🟢 متصل بنجاح (${status.latencyMs}ms)` : `🔴 ${status.error || 'غير متصل'}`,
      });
    } finally {
      setIsTestingKey(false);
    }
  };

  return (
    <section className="glass-card rounded-2xl border p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Key strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
          <span>مفتاح Google Gemini API (محادثة العميل المباشرة)</span>
        </h3>
        {testResult && (
          <span className={`font-mono-tabular text-xs font-semibold ${testResult.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
            {testResult.text}
          </span>
        )}
      </div>

      <p className="text-xs text-zinc-400 leading-relaxed">
        يتصل شات Gemini وخرائط الأماكن مباشرة بواجهة Google Gemini API الرسمية من جانب العميل بدون الحاجة لأي خادم وسيط. المفتاح الافتراضي يعمل فوراً، ويمكنك تخصيص مفتاحك وحفظه محلياً في <code className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-1.5 py-0.5 rounded text-[var(--dr-aqua)]"><bdi dir="ltr">localStorage</bdi></code> على هذا الجهاز.
      </p>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-zinc-300">
          <span className="font-medium">مفتاح API الخاص بك:</span>
          <button
            type="button"
            onClick={() => setShowApiKeyPlain((v) => !v)}
            className="min-h-[44px] px-2 text-xs text-[var(--dr-aqua)] hover:underline flex items-center gap-1 cursor-pointer"
          >
            {showApiKeyPlain ? <EyeOff strokeWidth={1.75} className="w-4 h-4" /> : <Eye strokeWidth={1.75} className="w-4 h-4" />}
            <span>{showApiKeyPlain ? 'إخفاء' : 'إظهار'}</span>
          </button>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type={showApiKeyPlain ? 'text' : 'password'}
            dir="ltr"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder="AQ... أو AIza..."
            className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] font-mono-tabular text-xs focus:outline-none focus:border-[var(--dr-aqua)]"
          />
          <GlassButton
            variant="primary"
            size="md"
            onClick={() => void handleSaveGeminiKey()}
            disabled={isTestingKey}
            className="text-xs whitespace-nowrap shrink-0"
          >
            {isTestingKey ? 'جارٍ الحفظ...' : 'حفظ المفتاح'}
          </GlassButton>
        </div>
      </div>

      {keyFeedback && (
        <div
          className={`p-2.5 rounded-xl text-xs leading-relaxed ${
            keyFeedback.startsWith('✓') || keyFeedback.includes('بنجاح')
              ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/15 border border-rose-500/30 text-rose-200'
          }`}
        >
          {keyFeedback}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-xs">
        <button
          type="button"
          onClick={() => void handleResetGeminiKey()}
          disabled={isTestingKey}
          className="min-h-[44px] px-2 text-zinc-400 hover:text-[var(--text-primary)] cursor-pointer underline text-xs transition-colors"
        >
          استعادة المفتاح الافتراضي الجاهز
        </button>
        <button
          type="button"
          onClick={() => void handleTestGeminiKey()}
          disabled={isTestingKey}
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--dr-aqua)]/30 text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/10 cursor-pointer text-xs transition-colors"
        >
          {isTestingKey ? 'جارٍ الفحص...' : 'فحص الاتصال بـ Google'}
        </button>
      </div>
    </section>
  );
};
