import React from 'react';
import { ALERT_ICON_BADGE, alertAccent, AlertMetaRow, ALERT_PRIMARY, isAdhanAlert, snoozeLabel, type AlertCardProps } from './alertCardParts';
import { FluentEmoji } from './FluentEmoji';
import { collapseRepeatedTitle, dedupeAlertBody } from './alertNameDedupe';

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
  className = '',
}) => {
  const bodyText = dedupeAlertBody(data.description, data.title);

  return (
    <div
      dir="rtl"
      role="alert"
      aria-live="assertive"
      className={`glass-elevated relative isolate overflow-hidden rounded-[36px] px-10 py-7 text-center font-[Cairo,system-ui,sans-serif] text-ink ${alertAccent(data)} ${className}`}
    >
      <div className="relative flex flex-col items-center gap-3">
        {data.emoji && (
          <div className={`${ALERT_ICON_BADGE} h-20 w-20 rounded-3xl`}>
            <FluentEmoji emoji={data.emoji} size={52} />
          </div>
        )}
        <AlertMetaRow data={data} countdownText={countdownText} queuedCount={queuedCount} className="justify-center text-base" />
        <p className="break-words text-4xl font-bold leading-snug text-ink">{collapseRepeatedTitle(data.title) || 'تنبيه إيقاع اليوم'}</p>
        {bodyText && (
          <p className="max-w-2xl whitespace-pre-line break-words rounded-xl border border-hairline bg-veil/40 sun:bg-[var(--sun-hover)] px-6 py-3 text-lg leading-relaxed text-[var(--text-muted)]">
            {bodyText}
          </p>
        )}
        {footer && <div className="text-sm text-[var(--text-muted)]">{footer}</div>}
      </div>

      <div className="relative mt-6 grid grid-cols-1 gap-3 md:grid-cols-3">
        {confirmActions.map((a) => (
          <button key={a.key} type="button" onClick={a.onClick} className={`md:col-span-3 w-full min-h-[44px] flex dr-press cursor-pointer items-center justify-center gap-2 rounded-2xl px-6 py-4 text-2xl font-bold ${a.className}`}>
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={onDone}
          className={`md:col-span-3 w-full min-h-[44px] flex dr-press cursor-pointer items-center justify-center gap-2 rounded-2xl px-6 py-4 text-2xl font-bold ${ALERT_PRIMARY}`}
        >
          {doneIcon}
          <span>{doneLabel}</span>
        </button>
        {onSnooze && !isAdhanAlert(data) &&
          (snoozePresets ?? [5, 10, 15]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onSnooze(m)}
              className="w-full min-h-[44px] dr-press cursor-pointer rounded-2xl border border-hairline bg-veil/40 sun:bg-well px-3 py-3.5 text-lg font-semibold text-ink hover:border-ink/25 sun:hover:bg-[var(--sun-hover)]"
            >
              {snoozeLabel(m)}
            </button>
          ))}
      </div>
    </div>
  );
};
