import { GeminiBusyError, transientStatus } from '../../services/gemini/quotaState';

export function formatGeminiChatError(err: unknown, hangTimedOut: boolean): {
  errMsg: string;
  isTransientRate: boolean;
} {
  const rawMsg =
    err instanceof DOMException && err.name === 'AbortError' && hangTimedOut
      ? 'طلب Gemini استغرق وقتاً أطول من اللازم بدون رد — اضغط «إعادة المحاولة».'
      : err instanceof Error
        ? err.message
        : 'حدث خطأ غير متوقع.';
  const status = transientStatus(err);
  if (status) {
    const errMsg = err instanceof GeminiBusyError || rawMsg.includes('جرّب بعد')
      ? rawMsg : new GeminiBusyError(status, Date.now() + 20_000).message;
    return { errMsg, isTransientRate: true };
  }
  const errMsg = rawMsg.startsWith('{') && rawMsg.length > 180
    ? 'تعذر استلام الرد من Gemini لحظياً — اضغط «إعادة المحاولة».' : rawMsg;
  return { errMsg, isTransientRate: false };
}
