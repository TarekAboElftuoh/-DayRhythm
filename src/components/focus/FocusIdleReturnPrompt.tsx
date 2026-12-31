import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { Pause, Play } from 'lucide-react';
import {
  formatIdleAwayDurationAr,
  type FocusIdleReturnPromptState,
} from '../../engines/focus/focusIdlePresence';
import { haptic } from '../../services/hapticBridge';
import { slide } from '../ui/modalMotion';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { GlassButton } from '../ui/GlassButton';
import { floatingGlassSurface } from '../ui/sheetTokens';

interface FocusIdleReturnPromptProps {
  prompt: FocusIdleReturnPromptState | null | undefined;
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

  const reduced = useReducedMotion();
  if (typeof document === 'undefined') return null;

  const awayLabel = prompt ? formatIdleAwayDurationAr(prompt.awayMinutes) : '';
  const reasonAr = prompt?.reason === 'locked' ? 'أثناء قفل الشاشة' : 'أثناء الابتعاد عن الجهاز';

  return createPortal(
    <AnimatePresence>
    {prompt && <m.div
      key="focus-idle-return"
      initial={{ opacity: 0, transform: slide(reduced ? 0 : 16) }} animate={{ opacity: 1, transform: slide(0) }} exit={{ opacity: 0, transform: slide(reduced ? 0 : 16) }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      role="dialog"
      aria-modal="false"
      aria-labelledby="dr-focus-idle-title"
      dir="rtl"
      className={`${floatingGlassSurface} bg-well fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] z-[75] mx-auto max-w-md rounded-[28px] sm:rounded-2xl border px-5 py-4 text-ink`}
    >
      <div className="min-w-0">
        <div id="dr-focus-idle-title" className="line-clamp-2 dr-phone-title text-sm font-bold">
          توقفت جلسة «<bdi>{prompt.title}</bdi>» تلقائياً
        </div>
        <p className="mt-1 dr-phone-meta text-xs leading-relaxed text-[var(--text-muted)]">
          توقف المؤقت {reasonAr} ({awayLabel}) واستُبعدت المدة من وقت التركيز.
        </p>
      </div>
      <div className="mt-3 flex items-center gap-2">
        <GlassButton
          variant="primary"
          onClick={() => { haptic('click'); onResume(); }}
          className="flex-1"
        >
          <Play strokeWidth={2} className="size-4 shrink-0" aria-hidden="true" />
          <span>استكمال الجلسة</span>
        </GlassButton>
        <button
          type="button"
          onClick={() => { haptic('tick'); onKeepPaused(); }}
          className="dr-press flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-hairline bg-[var(--bg-surface)] sun:bg-[var(--sun-hover)] px-3 py-2 dr-phone-meta text-xs font-semibold text-ink hover:border-ink/25 sun:hover:border-[var(--sun-hairline-strong)]"
        >
          <Pause strokeWidth={2} className="size-4 shrink-0" aria-hidden="true" />
          <span>إبقاء التوقف</span>
        </button>
      </div>
    </m.div>}
    </AnimatePresence>,
    document.body,
  );
};
