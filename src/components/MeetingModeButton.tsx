import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { MicOff } from 'lucide-react';
import type { QuietModeType } from '../types/dayrhythm';
import { MEETING_DURATIONS, meetingDurationLabel, meetingTapAction } from '../utils/meetingMode';
import { topBarIconClass } from './topBarStyles';
import { useBackPressHandler } from '../utils/useBackPressHandler';

const ROWS = [
  { mode: 'mute_audio' as const, label: '🔇 ميوت تام + إشعار' },
  { mode: 'vibrate_only' as const, label: '📳 اهتزاز فقط + إشعار' },
];

/** Top-bar Meeting Mode: stays lit while active; a tap ends it. */
export const MeetingModeButton: React.FC<{
  quietMode: QuietModeType;
  onSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
}> = ({ quietMode, onSetQuietMode }) => {
  const [open, setOpen] = useState(false);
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
      const edge = 12;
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
  const label = active ? 'إنهاء الاجتماع' : 'وضع الاجتماع';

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
          setOpen((v) => !v);
        }}
        className={topBarIconClass(active)}
      >
        <MicOff strokeWidth={1.75} className="w-4 h-4" />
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
              className="fixed z-[80] w-[calc(100%-24px)] sm:max-w-72 max-h-[calc(100dvh-24px)] overflow-y-auto glass-card rounded-2xl border p-3 space-y-3 text-[var(--text-primary)]"
            >
              <div className="text-xs text-zinc-400">اختر المدة والطريقة، وهتخلص لوحدها تلقائياً</div>
              {ROWS.map((row) => (
                <div key={row.mode} className="space-y-1">
                  <div className="text-xs font-medium text-zinc-300">{row.label}</div>
                  <div className="grid grid-cols-5 gap-1">
                    {MEETING_DURATIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => {
                          onSetQuietMode(row.mode, mins);
                          setOpen(false);
                        }}
                        className="min-h-[44px] rounded-xl bg-white/[0.04] hover:bg-white/[0.1] [html.theme-sun_&]:hover:bg-[var(--sun-hover)] border border-[var(--border-subtle)] text-xs font-mono-tabular text-[var(--text-primary)] cursor-pointer transition-colors"
                      >
                        {meetingDurationLabel(mins)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full min-h-[44px] text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer pt-1"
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
