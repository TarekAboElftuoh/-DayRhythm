import { useCallback, useEffect, useRef, useState } from 'react';
import {
  checkGeminiStatus,
  type GeminiConnectionStatus,
} from '../../services/apiClient';
import { getAiAccount, isAiAccount } from '../../ai/memory/accountScope';
import {
  getGeminiApiKey,
  resetGeminiApiKey,
  setGeminiApiKey,
} from '../../services/geminiClient';

export function useGeminiConnection(isActive: boolean) {
  const [geminiStatus, setGeminiStatus] = useState<GeminiConnectionStatus>({
    ok: false,
    connected: false,
    status: 'checking',
    model: 'gemini-3.5-flash-lite',
    latencyMs: 0,
  });
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(() => getGeminiApiKey());
  const [keySaveMessage, setKeySaveMessage] = useState<string | null>(null);
  const [isProbingKey, setIsProbingKey] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState === 'visible');
  /** Background checks run only while the user can see the assistant. */
  const watching = isActive && pageVisible;

  const probeInFlightRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const geminiStatusRef = useRef<GeminiConnectionStatus>(geminiStatus);

  useEffect(() => {
    geminiStatusRef.current = geminiStatus;
  }, [geminiStatus]);

  const runGeminiProbe = useCallback(async (forceProbe = false, silentCheck = false) => {
    const account = getAiAccount();
    if (probeInFlightRef.current || navigator.onLine === false) return;
    probeInFlightRef.current = true;
    if (!silentCheck) {
      setGeminiStatus((prev) => ({ ...prev, status: 'checking' }));
    }
    try {
      const res = await checkGeminiStatus(forceProbe);
      if (!isAiAccount(account)) return;
      setGeminiStatus(res);
      if (res.status === 'online') reconnectAttemptsRef.current = 0;
    } finally {
      probeInFlightRef.current = false;
    }
  }, []);

  const handleSaveApiKey = async () => {
    setIsProbingKey(true);
    setKeySaveMessage(null);
    try {
      const res = setGeminiApiKey(apiKeyDraft);
      setApiKeyDraft(res.saved);
      const probeRes = await checkGeminiStatus(true);
      setGeminiStatus(probeRes);
      if (probeRes.status === 'online') {
        setKeySaveMessage(`✓ تم حفظ المفتاح بنجاح! الاتصال بـ Gemini جاهز (${probeRes.latencyMs}ms)`);
      } else {
        setKeySaveMessage(probeRes.error || 'تم حفظ المفتاح ولكن تعذر الوصول لـ Gemini حالياً.');
      }
    } finally {
      setIsProbingKey(false);
    }
  };

  const handleResetApiKey = async () => {
    const def = resetGeminiApiKey();
    setApiKeyDraft(def);
    setIsProbingKey(true);
    setKeySaveMessage(null);
    try {
      const probeRes = await checkGeminiStatus(true);
      setGeminiStatus(probeRes);
      setKeySaveMessage(def ? 'تمت استعادة المفتاح الافتراضي الأصلي بنجاح ✓' : 'تم مسح المفتاح — أضف مفتاح Gemini API لتفعيل المساعد.');
    } finally {
      setIsProbingKey(false);
    }
  };

  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    if (!watching) return;
    // One check per opening, cached for 3 min. An offline status is checked for real: recovery may have been missed.
    const { status } = geminiStatusRef.current;
    void runGeminiProbe(status === 'offline', status !== 'checking');
    const intervalId = window.setInterval(() => void runGeminiProbe(false, true), 180_000);
    const handleNetworkRecover = () => {
      reconnectAttemptsRef.current = 0;
      void runGeminiProbe(true, true);
    };
    const handleFocus = () => {
      if (geminiStatusRef.current.status === 'offline') void runGeminiProbe(false, true);
    };
    window.addEventListener('online', handleNetworkRecover);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleNetworkRecover);
      window.removeEventListener('focus', handleFocus);
    };
  }, [watching, runGeminiProbe]);

  useEffect(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (!watching || geminiStatus.status !== 'offline' || !getGeminiApiKey()) return;
    const backoffDelaysMs = [3_000, 6_000, 12_000, 20_000, 30_000];
    const delayMs = backoffDelaysMs[Math.min(reconnectAttemptsRef.current, backoffDelaysMs.length - 1)];
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectAttemptsRef.current += 1;
      void runGeminiProbe(true, true);
    }, delayMs);
    return () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, [watching, geminiStatus.status, geminiStatus.checkedAtIso, runGeminiProbe]);

  useEffect(() => {
    const onKeyUpdated = () => {
      setApiKeyDraft(getGeminiApiKey());
      reconnectAttemptsRef.current = 0;
      void runGeminiProbe(true, false);
    };
    window.addEventListener('dayrhythm:gemini-key-updated', onKeyUpdated);
    return () => window.removeEventListener('dayrhythm:gemini-key-updated', onKeyUpdated);
  }, [runGeminiProbe]);

  return {
    geminiStatus,
    setGeminiStatus,
    runGeminiProbe,
    showApiKeyModal,
    setShowApiKeyModal,
    apiKeyDraft,
    setApiKeyDraft,
    keySaveMessage,
    setKeySaveMessage,
    isProbingKey,
    handleSaveApiKey,
    handleResetApiKey,
  };
}
