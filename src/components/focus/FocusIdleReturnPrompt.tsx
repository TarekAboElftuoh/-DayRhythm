import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play } from 'lucide-react';
import {
  formatIdleAwayDurationAr,
  type FocusIdleReturnPromptState,
} from '../../engines/focus/focusIdlePresence';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';

interface FocusIdleReturnPromptProps {
  prompt: FocusIdleReturnPromptState | null;
  onResume: () => void;
  onKeepPaused: () => void;
}

export const FocusIdleReturnPrompt: React.FC<FocusIdleReturnPromptProps> = ({
  prompt,
  onResume,
  onKeepPaused,
}) => {
  useBackPressHandler(Boolean(prompt), onKeepPaused, 'sheet');

  useEffect(() => {
    if (!prompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKeepPaused();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [prompt, onKeepPaused]);

  if (!prompt || typeof document === 'undefined') return null;

  const awayLabel = formatIdleAwayDurationAr(prompt.awayMinutes);
  const reasonAr = prompt.reason === 'locked' ? 'أثناء قفل الشاشة' : 'أثناء الابتعاد عن الجهاز';

  return createPortal(
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="dr-focus-idle-title"
      dir="rtl"
      className="glass-elevated fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[75] mx-auto max-w-md rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-4 text-[var(--text-primary)]"
    >
      <div className="min-w-0">
        <div id="dr-focus-idle-title" className="truncate text-sm font-bold">
          توقفت جلسة «{prompt.title}» تلقائياً
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
          توقف المؤقت {reasonAr} ({awayLabel}) واستُبعدت المدة من وقت التركيز.
        </p>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => { haptic('click'); onResume(); }}
          className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[var(--dr-aqua)] px-3 py-2 text-xs font-bold text-black transition-opacity duration-150 hover:opacity-90"
        >
          <Play strokeWidth={2} className="size-4 shrink-0" aria-hidden="true" />
          <span>استكمال الجلسة</span>
        </button>
        <button
          type="button"
          onClick={() => { haptic('tick'); onKeepPaused(); }}
          className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/40 [html.theme-sun_&]:bg-black/[0.04] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-white/25 [html.theme-sun_&]:hover:border-black/25"
        >
          <Pause strokeWidth={2} className="size-4 shrink-0" aria-hidden="true" />
          <span>إبقاء التوقف</span>
        </button>
      </div>
    </div>,
    document.body,
  );
};
