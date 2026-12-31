import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { Bell, BellOff, Vibrate } from 'lucide-react';
import type { QuietModeType } from '../types/dayrhythm';
import { MEETING_DURATIONS, meetingDurationLabel, meetingTapAction } from '../utils/meetingMode';
import { topBarIconClass } from './topBarStyles';
import { useBackPressHandler } from '../utils/useBackPressHandler';
import { formatDurationUi, useTr } from '../engines/i18nLive';

const MODES = [
  { mode: 'mute_audio' as const, label: ['إشعار صامت', 'Silent'] as const, Icon: BellOff },
  { mode: 'vibrate_only' as const, label: ['إشعار مع اهتزاز', 'Vibrate'] as const, Icon: Vibrate },
];

/** Top-bar Meeting Mode: stays lit while active; a tap ends it. */
export const MeetingModeButton: React.FC<{
  quietMode: QuietModeType;
  onSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
}> = ({ quietMode, onSetQuietMode }) => {
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<(typeof MODES)[number]['mode']>('mute_audio');
  const active = quietMode !== 'normal';
  const visible = open && !active;
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useBackPressHandler(visible, () => setOpen(false));

  useLayoutEffect(() => {
    if (active) setOpen(false);
  }, [active]);

  useLayoutEffect(() => {
    const button = trigger.current;
    const popover = panel.current;
    if (!visible || !button || !popover) return;

    const outside = (event: PointerEvent) => {
      const path = event.composedPath();
      if (!path.includes(button) && !path.includes(popover)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      button.focus({ preventScroll: true });
    };

    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [visible]);
  const label = active ? tr('إنهاء وضع الاجتماع', 'End meeting mode') : tr('وضع الاجتماع', 'Meeting mode');
  const ModeIcon = quietMode === 'vibrate_only' ? Vibrate : active ? BellOff : Bell;

  return (
    <div className="relative">
      <button
        type="button"
        ref={trigger}
        aria-pressed={active}
        aria-expanded={visible}
        aria-label={label}
        title={label}
        onClick={() => {
          if (meetingTapAction(quietMode) === 'end') {
            onSetQuietMode('normal', 0);
            setOpen(false);
            return;
          }
          setMode('mute_audio');
          setOpen((v) => !v);
        }}
        className={topBarIconClass(active)}
      >
        <ModeIcon aria-hidden="true" strokeWidth={1.75} className="w-4 h-4" />
      </button>

      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {visible && (
            <m.div
              ref={panel}
              role="dialog"
              aria-label={tr('مدة وضع الاجتماع', 'Meeting mode duration')}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className={[
                'fixed z-[80] end-[max(28px,calc((100vw-1380px)/2+24px))] w-[calc(100%-56px)] max-w-96',
                '[--panel-top:calc(68px+env(safe-area-inset-top))] [html.win-borderless_&]:[--panel-top:56px]',
                '[html.win-borderless_&]:[direction:ltr] [html.win-borderless_&]:end-7',
                'top-[var(--panel-top)] max-h-[calc(100dvh-var(--panel-top)-28px-env(safe-area-inset-bottom))]',
                'overflow-y-auto glass-card rounded-2xl border p-3 space-y-3 text-ink',
              ].join(' ')}
            >
              <div dir={tr('rtl', 'ltr')} role="group" aria-label={tr('طريقة التنبيه', 'Alert style')} className="grid grid-cols-2 gap-2">
                {MODES.map(({ mode: value, label: modeLabel, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                    className="dr-press flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] text-xs font-semibold aria-pressed:bg-[var(--dr-aqua)] aria-pressed:text-on-accent"
                  >
                    <Icon aria-hidden="true" strokeWidth={1.75} className="size-4" />
                    {tr(modeLabel[0], modeLabel[1])}
                  </button>
                ))}
              </div>
              <div dir={tr('rtl', 'ltr')} role="group" aria-label={tr('مدة وضع الاجتماع', 'Meeting mode duration')} className="grid grid-cols-5 gap-1">
                {MEETING_DURATIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-label={mins === 0 ? tr('حتى إيقافه يدويًا', 'Until turned off') : undefined}
                    onClick={() => {
                      onSetQuietMode(mode, mins);
                      setOpen(false);
                    }}
                    className="min-h-[44px] min-w-[44px] dr-press cursor-pointer rounded-xl border border-[var(--border-subtle)] text-xs font-mono-tabular hover:border-[var(--dr-aqua)]"
                  >
                    {mins === 0 ? tr(meetingDurationLabel(mins), 'Open') : formatDurationUi(mins)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="-my-1.5 w-full min-h-[44px] text-[13px] text-[var(--text-muted)] hover:text-ink dr-press cursor-pointer"
              >
                {tr('إلغاء', 'Cancel')}
              </button>
            </m.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
};
