import React, { useEffect, useRef, useState } from 'react';
import { SquareCheckBig, LoaderCircle, Mic, Sparkles, X } from 'lucide-react';
import { EmojiText } from '../components/EmojiText';
import { FluentEmoji } from '../components/FluentEmoji';
import { GlassButton } from '../components/ui/GlassButton';
import { FormSection } from '../components/medications/form/FormSection';
import { useSweep } from '../hooks/useSweep';
import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import '../styles/widget-glass-shimmer.css';
import {
  canUseQuickVoice,
  dismissQuickOverlay,
  openGeminiInApp,
  readQuickSnapshot,
  requestQuickVoice,
  triggerQuickHaptic,
} from './quickBridge';
import { QuickCaptureChips } from './QuickCaptureChips';
import { QuickHealthRow } from './QuickHealthRow';
import { readOverlayPayload, submitQuickCapture, type QuickCaptureOptions } from './quickPayload';
import { isBetweenDaily, isSnapshotToday, liveNowCard, nextDaily } from './quickToday';
import { MAX_QUICK_INPUT, useQuickAsk } from './useQuickAsk';
import { TimeText } from '../components/ui/TimeText';

const SUN_MODE_KEY = 'dayrhythm_sun_mode_v1';

/** Resolves Sun theme parity with Android WidgetStore.isSun, falling back to localStorage. */
export function resolveQuickOverlaySun(snapshot: WidgetSnapshotV1 | null, nowMs = Date.now()): boolean {
  if (snapshot) {
    const pushed = snapshot.theme === 'sun';
    const { sunriseEpochMs: sunrise, maghribEpochMs: maghrib } = snapshot;
    if (!snapshot.autoSun || sunrise <= 0 || maghrib <= sunrise) return pushed;
    const generated = snapshot.generatedAtMs || 0;
    const boundary = Math.min(nextDaily(sunrise, generated), nextDaily(maghrib, generated));
    return nowMs < boundary ? pushed : isBetweenDaily(nowMs, sunrise, maghrib);
  }
  if (typeof window === 'undefined') return false;
  try { return window.localStorage.getItem(SUN_MODE_KEY) === '1'; } catch { return false; }
}

const readHost = () => ({ snapshot: readQuickSnapshot(), payload: readOverlayPayload(), nowMs: Date.now() });

export const QuickOverlayRoot: React.FC = () => {
  const [{ snapshot, payload, nowMs }, setHost] = useState(readHost);
  const [voiceReady] = useState(canUseQuickVoice);
  const [capture, setCapture] = useState<QuickCaptureOptions>({});
  const [docVisible, setDocVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible',
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { ref: cardRef, fireSweep } = useSweep<HTMLDivElement>(true);
  const {
    input, setInput, message, setMessage, answer, setAnswer, asking, askFirst, ask,
  } = useQuickAsk(fireSweep);

  useEffect(() => {
    document.documentElement.classList.toggle('theme-sun', resolveQuickOverlaySun(snapshot, nowMs));
  }, [snapshot, nowMs]);

  useEffect(() => {
    document.documentElement.dir = 'rtl';
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') dismissQuickOverlay(); };
    const onVisibility = () => {
      const visible = document.visibilityState === 'visible';
      setDocVisible(visible);
      // The host keeps this page alive behind other apps, so the day may have moved on.
      if (visible) setHost(readHost());
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleAddTask = () => {
    const text = input.trim();
    if (!text) { inputRef.current?.focus(); return; }
    triggerQuickHaptic('click');
    const res = submitQuickCapture(text, capture, payload?.defaultPriority);
    if (res.ok) {
      fireSweep();
      setInput('');
      setAnswer('');
      setCapture({});
      setMessage({ tone: 'ok', text: res.dropped ? 'حُفظت المهمة دون الأولوية والمدة (حدّث التطبيق)' : 'تمت إضافة المهمة إلى يومك' });
    } else {
      setMessage({ tone: 'err', text: 'تعذر حفظ المهمة، أعد المحاولة' });
    }
  };

  const handleSubmit = () => {
    if (askFirst && input.trim()) void ask(input);
    else handleAddTask();
  };

  const handleVoice = () => {
    triggerQuickHaptic('tick');
    if (!requestQuickVoice()) setMessage({ tone: 'err', text: 'الإدخال الصوتي غير متاح هنا' });
  };

  const nowCard = liveNowCard(snapshot, nowMs);
  // Yesterday's cups and dose must not be shown, or confirmed, as today's.
  const todaySnapshot = snapshot && isSnapshotToday(snapshot, nowMs) ? snapshot : null;

  return (
    <div dir="rtl" className="min-h-dvh w-full flex items-end sm:items-center justify-center px-7 pt-[max(16px,env(safe-area-inset-top))] pb-[max(28px,env(safe-area-inset-bottom))] bg-transparent">
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        data-shimmer-paused={docVisible ? 'false' : 'true'}
        aria-label="التحكم السريع — إيقاع اليوم"
        className="w-full max-w-md max-h-[calc(100dvh-44px)] overflow-y-auto glass-elevated dr-widget-shimmer rounded-[28px] border border-[var(--border-subtle)] p-4 space-y-3 text-ink"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <FluentEmoji emoji={nowCard?.emoji ?? '🌿'} size={18} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--dr-aqua)]">إيقاع اليوم · سريع</div>
              {nowCard && (
                <div className="text-xs text-[var(--text-muted)] truncate">
                  <EmojiText text={nowCard.title} size={12} />
                  {nowCard.time12h ? <span className="font-mono-tabular"> · <TimeText value={nowCard.time12h} /></span> : null}
                </div>
              )}
            </div>
          </div>
          <GlassButton variant="ghost" size="icon" onClick={dismissQuickOverlay} aria-label="إغلاق">
            <X strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={input}
            maxLength={MAX_QUICK_INPUT}
            enterKeyHint={askFirst ? 'send' : 'done'}
            onChange={(e) => { setInput(e.target.value); if (message) setMessage(null); }}
            placeholder={askFirst ? 'اسأل Gemini عن يومك' : 'أضف مهمة أو اسأل عن يومك'}
            className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-locked)] px-4 text-sm text-ink placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)] transition-[border-color,box-shadow] duration-150"
          />
          {voiceReady && (
            <GlassButton variant="default" size="icon" onClick={handleVoice} aria-label="إدخال صوتي">
              <Mic strokeWidth={1.75} className="w-4 h-4" />
            </GlassButton>
          )}
        </form>

        <QuickCaptureChips payload={payload} value={capture} onChange={setCapture} />

        <div className="grid grid-cols-2 gap-2">
          <GlassButton variant={askFirst ? 'pill' : 'primary'} size="md" onClick={handleAddTask} disabled={!input.trim()}>
            <SquareCheckBig strokeWidth={1.75} className="w-4 h-4 shrink-0" />
            <span>إضافة مهمة</span>
          </GlassButton>
          <GlassButton variant={askFirst ? 'primary' : 'pill'} size="md" onClick={() => void ask(input)} disabled={asking}>
            {asking ? <LoaderCircle strokeWidth={1.75} className="w-4 h-4 animate-spin shrink-0" /> : <Sparkles strokeWidth={1.75} className={`w-4 h-4 shrink-0 ${askFirst ? '' : 'text-[var(--dr-aqua)]'}`} />}
            <span>اسأل عن يومي</span>
          </GlassButton>
        </div>

        <QuickHealthRow key={snapshot?.generatedAtMs ?? 0} payload={payload} snapshot={todaySnapshot} onStatus={setMessage} onDone={fireSweep} />

        <div className="-mt-3">
          <FormSection show={message !== null} view={message?.tone}>
            {message && (
              <div className="pt-3">
                <div
                  role="status"
                  aria-live="polite"
                  className={`rounded-2xl border px-3 py-2 text-xs flex items-center gap-2 ${
                    message.tone === 'ok'
                      ? 'border-[var(--status-success)]/30 bg-[var(--status-success)]/10 text-[var(--status-success)]'
                      : 'border-[var(--status-danger)]/30 bg-[var(--status-danger)]/10 text-[var(--status-danger)]'
                  }`}
                >
                  <FluentEmoji emoji={message.tone === 'ok' ? '✅' : '⚠️'} size={14} className="shrink-0" />
                  <span className="min-w-0 flex-1">{message.text}</span>
                  {message.openGemini && (
                    <GlassButton variant="pill" size="sm" onClick={openGeminiInApp} className="shrink-0">افتح التطبيق</GlassButton>
                  )}
                </div>
              </div>
            )}
          </FormSection>
          <FormSection show={answer !== ''} size={answer.length}>
            {answer && (
              <div className="pt-3">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-locked)] px-4 py-3 text-[13px] leading-relaxed text-ink whitespace-pre-wrap max-h-[34dvh] overflow-y-auto">
                  <EmojiText text={answer} size={14} />
                </div>
              </div>
            )}
          </FormSection>
        </div>
      </div>
    </div>
  );
};
