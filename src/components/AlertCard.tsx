import React from 'react';
import { Bell, BellOff, Clock, Droplets, X } from 'lucide-react';
import { FusedCardBackdrop, FusedEmojiPair } from './FusedCardBackdrop';

/** Pure-data view of an alert; both the in-app overlay and the Windows WebView2 card map into this. */
export interface AlertCardData {
  emoji: string;
  title: string;
  description?: string;
  sourceLabel: string;
  time12h: string;
  isWater?: boolean;
  isMedication?: boolean;
  isContinuous?: boolean;
  /** Present → diagonal two-triangle fused sun-habit card. */
  fusion?: {
    secondaryEmoji: string;
    primaryColorHex: string;
    secondaryColorHex: string;
    fusedDescriptionAr?: string;
  };
}

export interface AlertCardAction {
  key: string;
  label: string;
  icon?: React.ReactNode;
  /** Tailwind classes for the filled button (background + text). */
  className: string;
  onClick: () => void;
}

export interface AlertCardProps {
  data: AlertCardData;
  /** 'compact' = corner card / Windows toast; 'large' = full secondary-screen card. */
  size?: 'compact' | 'large';
  /** Countdown bar (0-100). Omitted → no bar. */
  progressPct?: number;
  countdownText?: string;
  queuedCount?: number;
  snoozeMinutes?: number;
  /** Extra confirm actions (water / medication / task), rendered before snooze + done. */
  confirmActions?: AlertCardAction[];
  doneLabel?: string;
  onDone: () => void;
  onSnooze?: (minutes: number) => void;
  /** Extra snooze presets (large size shows 5/10/15). */
  snoozePresets?: number[];
  onClose?: () => void;
  /** Footer line (e.g. elapsed time on the big card). */
  footer?: React.ReactNode;
  renderEmoji?: (emoji: string, size: number) => React.ReactNode;
  className?: string;
}

const defaultEmoji = (emoji: string, size: number) => (
  <span style={{ fontSize: size, lineHeight: 1 }} aria-hidden="true">{emoji}</span>
);

export const AlertCard: React.FC<AlertCardProps> = ({
  data,
  size = 'compact',
  progressPct,
  countdownText,
  queuedCount,
  snoozeMinutes = 5,
  confirmActions = [],
  doneLabel = 'تم',
  onDone,
  onSnooze,
  snoozePresets,
  onClose,
  footer,
  renderEmoji = defaultEmoji,
  className = '',
}) => {
  const large = size === 'large';
  const { fusion } = data;
  const isWater = Boolean(data.isWater);
  const accent = isWater ? '#38BDF8' : data.isMedication ? '#FB7185' : '#7FFFD4';
  const accentText = isWater ? 'text-sky-300' : data.isMedication ? 'text-rose-300' : 'text-[var(--dr-aqua)]';
  const bodyText = fusion?.fusedDescriptionAr || data.description;
  const emojiSize = large ? 64 : 28;

  return (
    <div
      dir="rtl"
      role="alert"
      aria-live="assertive"
      className={[
        'relative isolate overflow-hidden border bg-black text-right font-[Cairo,system-ui,sans-serif]',
        large ? 'rounded-[36px] px-10 py-10 text-center' : 'rounded-2xl',
        className,
      ].join(' ')}
      style={{ backgroundColor: '#000000', borderColor: `${accent}bf` }}
    >
      {fusion && <FusedCardBackdrop primaryHex={fusion.primaryColorHex} secondaryHex={fusion.secondaryColorHex} />}

      {typeof progressPct === 'number' && !large && (
        <div className="relative h-1 w-full bg-white/10 overflow-hidden">
          <div
            className="h-full w-full origin-right transition-transform duration-1000 ease-linear"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`, background: accent }}
          />
        </div>
      )}

      <div className={large ? 'relative' : 'relative space-y-3 p-4'}>
        <div className={large ? 'flex flex-col items-center' : 'flex items-start justify-between gap-2.5'}>
          <div className={large ? 'flex flex-col items-center gap-4' : 'flex min-w-0 flex-1 items-start gap-3'}>
            {fusion ? (
              <FusedEmojiPair
                habitEmoji={renderEmoji(data.emoji, large ? 48 : 24)}
                sunEmoji={renderEmoji(fusion.secondaryEmoji, large ? 48 : 24)}
                primaryHex={fusion.primaryColorHex}
                secondaryHex={fusion.secondaryColorHex}
                size={large ? 'lg' : undefined}
              />
            ) : (
              <div
                className={`flex shrink-0 items-center justify-center border bg-black ${
                  large ? 'h-28 w-28 rounded-full' : 'h-11 w-11 rounded-xl'
                }`}
                style={{ borderColor: `${accent}55` }}
              >
                {renderEmoji(data.emoji, emojiSize)}
              </div>
            )}

            <div className={large ? 'min-w-0' : 'min-w-0 flex-1'}>
              <div className={`flex flex-wrap items-center gap-1.5 ${large ? 'justify-center text-base' : 'text-xs'}`}>
                <span className={`inline-flex items-center gap-1 font-bold ${accentText}`}>
                  {isWater ? <Droplets strokeWidth={1.75} className="h-4 w-4" /> : <Bell strokeWidth={1.75} className="h-4 w-4" />}
                  <span>{data.sourceLabel}</span>
                </span>
                {data.time12h && (
                  <>
                    <span className="text-zinc-500">·</span>
                    <span className="font-mono-tabular font-semibold text-zinc-200">{data.time12h}</span>
                  </>
                )}
                {countdownText && !data.isContinuous && (
                  <>
                    <span className="text-zinc-500">·</span>
                    <span className="font-mono-tabular text-zinc-400">{countdownText}</span>
                  </>
                )}
                {typeof queuedCount === 'number' && queuedCount > 0 && (
                  <span className="rounded-full border border-[#7FFFD4]/35 bg-[#7FFFD4]/15 px-1.5 py-0.5 text-xs font-bold text-[var(--dr-aqua)]">
                    +{queuedCount} في الانتظار
                  </span>
                )}
              </div>
              <p className={`break-words font-bold leading-snug text-white ${large ? 'mt-3 text-4xl' : 'mt-1 text-sm'}`}>
                {data.title || 'تنبيه إيقاع اليوم'}
              </p>
              {bodyText && (
                <p
                  className={`whitespace-pre-line break-words rounded-xl border border-white/[0.07] leading-relaxed ${
                    large ? 'mx-auto mt-5 max-w-2xl px-6 py-4 text-lg' : 'mt-1.5 px-2.5 py-2 text-xs'
                  } ${fusion ? 'bg-black/60 text-zinc-100' : 'bg-white/[0.04] text-zinc-300'}`}
                >
                  {bodyText}
                </p>
              )}
            </div>
          </div>

          {onClose && !large && (
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white sm:min-h-[36px] sm:min-w-[36px]"
              aria-label="إغلاق التنبيه"
              title="إغلاق وإيقاف الصوت على أجهزتك"
            >
              <X strokeWidth={1.75} className="h-4 w-4" />
            </button>
          )}
        </div>

        {footer && <div className="mt-4 text-sm text-zinc-400">{footer}</div>}

        {large ? (
          <div className="mt-8 grid grid-cols-3 gap-3">
            {confirmActions.map((a) => (
              <button key={a.key} type="button" onClick={a.onClick} className={`col-span-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-6 py-4 text-2xl font-bold ${a.className}`}>
                {a.icon}
                <span>{a.label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={onDone}
              className="col-span-3 cursor-pointer rounded-2xl px-6 py-4 text-2xl font-bold text-black transition-transform active:scale-[0.98]"
              style={{ background: accent }}
            >
              {doneLabel}
            </button>
            {onSnooze &&
              (snoozePresets ?? [5, 10, 15]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onSnooze(m)}
                  className="cursor-pointer rounded-2xl border border-white/15 bg-white/[0.04] px-3 py-3.5 text-lg font-semibold text-zinc-100 hover:border-white/30"
                >
                  تأجيل {m} د
                </button>
              ))}
          </div>
        ) : (
          <div className="relative flex flex-wrap items-center justify-end gap-2">
            {confirmActions.map((a) => (
              <button
                key={a.key}
                type="button"
                onClick={a.onClick}
                className={`flex min-h-[46px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold sm:min-h-[40px] sm:flex-none ${a.className}`}
              >
                {a.icon}
                <span>{a.label}</span>
              </button>
            ))}
            {onSnooze && (
              <button
                type="button"
                onClick={() => onSnooze(snoozeMinutes)}
                className="flex min-h-[46px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-[#7FFFD4]/45 bg-[#7FFFD4]/12 px-3 py-2 text-xs font-bold text-[var(--dr-aqua)] transition-colors hover:bg-[#7FFFD4]/22 sm:min-h-[40px]"
                title={`تأجيل التنبيه وإعادة التذكير بعد ${snoozeMinutes} دقيقة`}
              >
                <Clock strokeWidth={1.75} className="h-4 w-4" />
                <span>تأجيل {snoozeMinutes} د</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDone}
              className={`flex min-h-[46px] cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors sm:min-h-[40px] ${
                data.isContinuous
                  ? 'bg-[var(--dr-aqua)] text-black hover:bg-[var(--dr-aqua-strong)]'
                  : 'border border-white/15 bg-white/[0.06] text-zinc-100 hover:bg-white/15'
              }`}
            >
              {data.isContinuous && <BellOff strokeWidth={1.75} className="h-4 w-4" />}
              <span>{doneLabel}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
