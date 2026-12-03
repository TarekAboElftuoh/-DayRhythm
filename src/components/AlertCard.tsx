import React from 'react';
import { BellOff, Clock, X } from 'lucide-react';
import { FusedCardBackdrop, FusedEmojiPair } from './FusedCardBackdrop';
import { AlertCardLarge } from './AlertCardLarge';
import { alertAccent, AlertMetaRow, defaultAlertEmoji, type AlertCardProps } from './alertCardParts';

export type { AlertCardAction, AlertCardData, AlertCardProps } from './alertCardParts';

export const AlertCard: React.FC<AlertCardProps> = (props) => {
  if (props.size === 'large') return <AlertCardLarge {...props} />;
  const {
    data,
    progressPct,
    countdownText,
    queuedCount,
    snoozeMinutes = 5,
    confirmActions = [],
    doneLabel = 'تم',
    doneIcon,
    doneClassName,
    onDone,
    onSnooze,
    onClose,
    footer,
    renderEmoji = defaultAlertEmoji,
    className = '',
  } = props;
  const { fusion } = data;
  const { accent } = alertAccent(data);
  const bodyText = fusion?.fusedDescriptionAr || data.description;

  return (
    <div
      dir="rtl"
      role="alert"
      aria-live="assertive"
      className={`relative isolate overflow-hidden rounded-2xl border bg-black text-right font-[Cairo,system-ui,sans-serif] ${className}`}
      style={{ backgroundColor: '#000000', borderColor: `${accent}bf` }}
    >
      {fusion && <FusedCardBackdrop primaryHex={fusion.primaryColorHex} secondaryHex={fusion.secondaryColorHex} />}

      {typeof progressPct === 'number' && (
        <div className="relative h-1 w-full bg-white/10 overflow-hidden">
          <div
            className="h-full w-full origin-right transition-transform duration-1000 ease-linear"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`, background: accent }}
          />
        </div>
      )}

      <div className="relative space-y-3 p-4">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            {fusion ? (
              <FusedEmojiPair
                habitEmoji={renderEmoji(data.emoji, 24)}
                sunEmoji={renderEmoji(fusion.secondaryEmoji, 24)}
                primaryHex={fusion.primaryColorHex}
                secondaryHex={fusion.secondaryColorHex}
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-black" style={{ borderColor: `${accent}55` }}>
                {renderEmoji(data.emoji, 28)}
              </div>
            )}

            <div className="min-w-0 flex-1">
              <AlertMetaRow data={data} countdownText={countdownText} queuedCount={queuedCount} className="text-xs" />
              <p className="mt-1 break-words text-sm font-bold leading-snug text-white">{data.title || 'تنبيه إيقاع اليوم'}</p>
              {bodyText && (
                <p
                  className={`mt-1.5 whitespace-pre-line break-words rounded-xl border border-white/[0.07] px-2.5 py-2 text-xs leading-relaxed ${
                    fusion ? 'bg-black/60 text-zinc-100' : 'bg-white/[0.04] text-zinc-300'
                  }`}
                >
                  {bodyText}
                </p>
              )}
            </div>
          </div>

          {onClose && (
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
              doneClassName ??
              (data.isContinuous
                ? 'bg-[var(--dr-aqua)] text-black hover:bg-[var(--dr-aqua-strong)]'
                : 'border border-white/15 bg-white/[0.06] text-zinc-100 hover:bg-white/15')
            }`}
          >
            {doneIcon ?? (data.isContinuous && <BellOff strokeWidth={1.75} className="h-4 w-4" />)}
            <span>{doneLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
