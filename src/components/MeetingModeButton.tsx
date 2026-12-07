import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MicOff } from 'lucide-react';
import type { QuietModeType } from '../types/dayrhythm';
import { MEETING_DURATIONS, meetingDurationLabel, meetingTapAction } from '../utils/meetingMode';
import { topBarIconClass } from './topBarStyles';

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
  const label = active ? 'إنهاء الاجتماع' : 'وضع الاجتماع';

  return (
    <div className="relative">
      <button
        type="button"
        aria-pressed={active}
        aria-expanded={open}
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

      <AnimatePresence>
        {open && !active && (
          <m.div
            dir="rtl"
            role="dialog"
            aria-label="مدة وضع الاجتماع"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-x-3 top-[calc(env(safe-area-inset-top)+56px)] sm:absolute sm:inset-x-auto sm:right-0 sm:left-auto sm:top-full sm:mt-2 z-50 sm:w-72 max-w-[calc(100vw-24px)] rounded-2xl border border-white/15 bg-[#090B0E]/88 backdrop-blur-[8px] sm:backdrop-blur-[12px] backdrop-saturate-150 p-3.5 space-y-2.5 shadow-2xl shadow-black/60 [.theme-sun_&]:bg-[#eef1f4]/92 [.theme-sun_&]:border-black/12 [.theme-sun_&]:shadow-black/20 [.theme-sun_&]:text-zinc-900"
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
                      className="min-h-[44px] sm:min-h-[34px] rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-[var(--border-subtle)] text-xs font-mono-tabular text-zinc-200 cursor-pointer transition-colors"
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
              className="w-full min-h-[44px] sm:min-h-[34px] text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer pt-1"
            >
              إلغاء
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};
