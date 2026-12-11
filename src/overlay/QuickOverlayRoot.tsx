import React, { useEffect, useRef, useState } from 'react';
import { CheckSquare, Loader2, Mic, Send, Sparkles, X } from 'lucide-react';
import { EmojiText } from '../components/EmojiText';
import { FluentEmoji } from '../components/FluentEmoji';
import { GlassButton } from '../components/ui/GlassButton';
import { useSweep } from '../hooks/useSweep';
import { useAmbientGlassLight } from '../hooks/useAmbientGlassLight';
import type { WidgetSnapshotV1 } from '../app/widgetSnapshotBuilder';
import { askTodayFromSnapshot } from './askToday';
import {
  bindQuickVoiceListener,
  dismissQuickOverlay,
  readQuickSnapshot,
  requestQuickVoice,
  submitQuickTask,
  triggerQuickHaptic,
} from './quickBridge';

export const QuickOverlayRoot: React.FC = () => {
  const [snapshot] = useState<WidgetSnapshotV1 | null>(() => readQuickSnapshot());
  const [input, setInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [answer, setAnswer] = useState<string>('');
  const [asking, setAsking] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { ref: cardRef, fireSweep } = useSweep<HTMLDivElement>(true);
  useAmbientGlassLight();

  useEffect(() => {
    const isSun = snapshot?.theme === 'sun';
    document.documentElement.classList.toggle('theme-sun', isSun);
    document.documentElement.dir = 'rtl';
    inputRef.current?.focus();
    const unbindVoice = bindQuickVoiceListener((text) => {
      setInput((prev) => (prev ? `${prev} ${text}` : text));
      inputRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissQuickOverlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unbindVoice();
      window.removeEventListener('keydown', onKeyDown);
      abortRef.current?.abort();
    };
  }, [snapshot]);

  const handleAddTask = () => {
    const text = input.trim();
    if (!text) {
      inputRef.current?.focus();
      return;
    }
    triggerQuickHaptic('click');
    const res = submitQuickTask(text);
    if (res.ok) {
      fireSweep();
      setInput('');
      setAnswer('');
      setStatusMsg({ tone: 'ok', text: 'تمت إضافة المهمة إلى يومك' });
    } else {
      setStatusMsg({ tone: 'err', text: 'تعذر حفظ المهمة عبر الجسر السريع' });
    }
  };

  const handleAskToday = async (overrideQuestion?: string) => {
    const question = (overrideQuestion ?? input).trim() || 'ما القادم في يومي الآن؟';
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    triggerQuickHaptic('tick');
    setAsking(true);
    setStatusMsg(null);
    const res = await askTodayFromSnapshot(question, snapshot, ctrl.signal);
    if (ctrl.signal.aborted) return;
    setAsking(false);
    if (res.ok) {
      fireSweep();
      setAnswer(res.answer);
    } else if (res.answer) {
      setStatusMsg({ tone: 'err', text: res.answer });
    }
  };

  const handleVoice = () => {
    triggerQuickHaptic('tick');
    if (!requestQuickVoice('ar-EG')) {
      setStatusMsg({ tone: 'err', text: 'الإدخال الصوتي غير متاح هنا' });
    }
  };

  const nowCard = snapshot?.nowCard ?? null;

  return (
    <div dir="rtl" className="min-h-dvh w-full flex items-end sm:items-center justify-center p-3 pb-[max(12px,env(safe-area-inset-bottom))] bg-transparent">
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        data-ambient-glass="hero"
        aria-label="التحكم السريع — إيقاع اليوم"
        className="w-full max-w-md glass-elevated rounded-[28px] border p-4 space-y-3 text-zinc-100"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <FluentEmoji emoji={nowCard?.emoji ?? '✨'} size={18} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-[var(--dr-aqua)]">إيقاع اليوم · سريع</div>
              {nowCard && (
                <div className="text-xs text-zinc-400 truncate">
                  <EmojiText text={nowCard.title} size={12} />
                  {nowCard.time12h ? <span className="font-mono-tabular"> · {nowCard.time12h}</span> : null}
                </div>
              )}
            </div>
          </div>
          <GlassButton variant="ghost" size="icon" onClick={dismissQuickOverlay} aria-label="إغلاق">
            <X strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAddTask();
          }}
          className="flex items-center gap-2"
        >
          <GlassButton variant="default" size="icon" onClick={handleVoice} aria-label="إدخال صوتي">
            <Mic strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
          <input
            ref={inputRef}
            type="text"
            value={input}
            maxLength={200}
            onChange={(e) => { setInput(e.target.value); if (statusMsg) setStatusMsg(null); }}
            placeholder="أضف مهمة أو اسأل عن يومك..."
            className="flex-1 min-w-0 min-h-[44px] rounded-2xl border border-white/15 bg-black/60 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#7FFFD4]/60"
          />
          <GlassButton variant="primary" size="icon" type="submit" disabled={!input.trim()} aria-label="إضافة">
            <Send strokeWidth={1.75} className="w-4 h-4" />
          </GlassButton>
        </form>

        <div className="grid grid-cols-2 gap-2">
          <GlassButton variant="primary" size="md" onClick={handleAddTask} disabled={!input.trim()}>
            <CheckSquare strokeWidth={1.75} className="w-4 h-4 shrink-0" />
            <span>إضافة مهمة</span>
          </GlassButton>
          <GlassButton variant="pill" size="md" onClick={() => void handleAskToday()} disabled={asking}>
            {asking ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin shrink-0" /> : <Sparkles strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" />}
            <span>اسأل عن يومي</span>
          </GlassButton>
        </div>

        {statusMsg && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-2xl border px-3 py-2 text-xs flex items-center gap-1.5 ${
              statusMsg.tone === 'ok'
                ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-400/30 bg-rose-500/10 text-rose-300'
            }`}
          >
            <FluentEmoji emoji={statusMsg.tone === 'ok' ? '✅' : '⚠️'} size={14} className="shrink-0" />
            <span>{statusMsg.text}</span>
          </div>
        )}

        {answer && (
          <div className="rounded-2xl border border-white/10 bg-black/50 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-100 whitespace-pre-wrap max-h-[34dvh] overflow-y-auto">
            <EmojiText text={answer} size={14} />
          </div>
        )}
      </div>
    </div>
  );
};
