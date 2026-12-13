import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { Bell, BellOff, Vibrate } from 'lucide-react';
import type { QuietModeType } from '../types/dayrhythm';
import { MEETING_DURATIONS, meetingDurationLabel, meetingTapAction } from '../utils/meetingMode';
import { topBarIconClass } from './topBarStyles';
import { useBackPressHandler } from '../utils/useBackPressHandler';

const MODES = [
  { mode: 'mute_audio' as const, label: 'إشعار صامت', Icon: BellOff },
  { mode: 'vibrate_only' as const, label: 'إشعار مع اهتزاز', Icon: Vibrate },
];

/** Top-bar Meeting Mode: stays lit while active; a tap ends it. */
export const MeetingModeButton: React.FC<{
  quietMode: QuietModeType;
  onSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
}> = ({ quietMode, onSetQuietMode }) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<(typeof MODES)[number]['mode']>('mute_audio');
  const active = quietMode !== 'normal';
  const visible = open && !active;
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useBackPressHandler(visible, () => setOpen(false));

  useLayoutEffect(() => {
    const button = trigger.current;
    const popover = panel.current;
    if (!visible || !button || !popover) return;

    const position = () => {
      const rect = button.getBoundingClientRect();
      const { width, height } = popover.getBoundingClientRect();
      const edge = 28;
      const maxLeft = document.documentElement.clientWidth - width - edge;
      const maxTop = window.innerHeight - height - edge;
      const left = rect.right - width;
      const below = rect.bottom + 8;
      const above = rect.top - height - 8;
      const top = below > maxTop && above >= edge ? above : below;
      popover.style.left = Math.max(edge, Math.min(left, maxLeft)) + 'px';
      popover.style.top = Math.max(edge, Math.min(top, maxTop)) + 'px';
    };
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

    position();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(popover);
    observer?.observe(button);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [visible]);
  const label = active ? 'إنهاء وضع الاجتماع' : 'وضع الاجتماع';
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
              dir="rtl"
              role="dialog"
              aria-label="مدة وضع الاجتماع"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed z-[80] w-[calc(100%-56px)] sm:max-w-96 max-h-[calc(100dvh-24px)] overflow-y-auto glass-card rounded-2xl border p-3 space-y-3 text-[var(--text-primary)]"
            >
              <div role="group" aria-label="طريقة التنبيه" className="grid grid-cols-2 gap-2">
                {MODES.map(({ mode: value, label: modeLabel, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => setMode(value)}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] text-xs font-semibold aria-pressed:bg-[var(--dr-aqua)] aria-pressed:text-[#000000] [html.theme-sun_&]:aria-pressed:text-[#ffffff]"
                  >
                    <Icon aria-hidden="true" strokeWidth={1.75} className="size-4" />
                    {modeLabel}
                  </button>
                ))}
              </div>
              <div role="group" aria-label="مدة وضع الاجتماع" className="grid grid-cols-5 gap-1">
                {MEETING_DURATIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-label={mins === 0 ? 'حتى إيقافه يدويًا' : undefined}
                    onClick={() => {
                      onSetQuietMode(mode, mins);
                      setOpen(false);
                    }}
                    className="min-h-[44px] min-w-[44px] cursor-pointer rounded-xl border border-[var(--border-subtle)] text-xs font-mono-tabular transition-colors hover:border-[var(--dr-aqua)]"
                  >
                    {meetingDurationLabel(mins)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full min-h-[44px] text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer pt-1"
              >
                إلغاء
              </button>
            </m.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
};
