import React from 'react';
import { FusedCardBackdrop, FusedEmojiPair } from './FusedCardBackdrop';
import { alertAccent, AlertMetaRow, defaultAlertEmoji, type AlertCardProps } from './alertCardParts';

/** The big secondary-screen card: one centred column, sized by its content. */
export const AlertCardLarge: React.FC<AlertCardProps> = ({
  data,
  countdownText,
  queuedCount,
  confirmActions = [],
  doneLabel = 'تم',
  doneIcon,
  onDone,
  onSnooze,
  snoozePresets,
  footer,
  renderEmoji = defaultAlertEmoji,
  className = '',
}) => {
  const { fusion } = data;
  const { accent } = alertAccent(data);
  const bodyText = fusion?.fusedDescriptionAr || data.description;

  return (
    <div
      dir="rtl"
      role="alert"
      aria-live="assertive"
      className={`relative isolate overflow-hidden rounded-[36px] border bg-black px-10 py-7 text-center font-[Cairo,system-ui,sans-serif] ${className}`}
      style={{ backgroundColor: '#000000', borderColor: `${accent}bf` }}
    >
      {fusion && <FusedCardBackdrop primaryHex={fusion.primaryColorHex} secondaryHex={fusion.secondaryColorHex} />}

      <div className="relative flex flex-col items-center gap-3">
        {fusion ? (
          <FusedEmojiPair
            habitEmoji={renderEmoji(data.emoji, 48)}
            sunEmoji={renderEmoji(fusion.secondaryEmoji, 48)}
            primaryHex={fusion.primaryColorHex}
            secondaryHex={fusion.secondaryColorHex}
            size="lg"
          />
        ) : (
          <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-full border bg-black" style={{ borderColor: `${accent}55` }}>
            {renderEmoji(data.emoji, 64)}
          </div>
        )}
        <AlertMetaRow data={data} countdownText={countdownText} queuedCount={queuedCount} className="justify-center text-base" />
        <p className="break-words text-4xl font-bold leading-snug text-white">{data.title || 'تنبيه إيقاع اليوم'}</p>
        {bodyText && (
          <p
            className={`max-w-2xl whitespace-pre-line break-words rounded-xl border border-white/[0.07] px-6 py-3 text-lg leading-relaxed ${
              fusion ? 'bg-black/60 text-zinc-100' : 'bg-white/[0.04] text-zinc-300'
            }`}
          >
            {bodyText}
          </p>
        )}
        {footer && <div className="text-sm text-zinc-400">{footer}</div>}
      </div>

      <div className="relative mt-6 grid grid-cols-3 gap-3">
        {confirmActions.map((a) => (
          <button key={a.key} type="button" onClick={a.onClick} className={`col-span-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-6 py-4 text-2xl font-bold ${a.className}`}>
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={onDone}
          className="col-span-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-6 py-4 text-2xl font-bold text-black transition-transform active:scale-[0.98]"
          style={{ background: accent }}
        >
          {doneIcon}
          <span>{doneLabel}</span>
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
    </div>
  );
};
