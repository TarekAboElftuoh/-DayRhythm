import React from 'react';
import { ALERT_BORDER, alertAccent, AlertMetaRow, defaultAlertEmoji, isAdhanAlert, snoozeLabel, type AlertCardProps } from './alertCardParts';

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
  const bodyText = data.description;

  return (
    <div
      dir="rtl"
      role="alert"
      aria-live="assertive"
      className={`glass-card relative isolate overflow-hidden rounded-[36px] border px-10 py-7 text-center font-[Cairo,system-ui,sans-serif] text-[var(--text-primary)] ${ALERT_BORDER} ${alertAccent(data)} ${className}`}
    >
      <div className="relative flex flex-col items-center gap-3">
        <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {renderEmoji(data.emoji, 64)}
        </div>
        <AlertMetaRow data={data} countdownText={countdownText} queuedCount={queuedCount} className="justify-center text-base" />
        <p className="break-words text-4xl font-bold leading-snug text-[var(--text-primary)]">{data.title || 'تنبيه إيقاع اليوم'}</p>
        {bodyText && (
          <p className="max-w-2xl whitespace-pre-line break-words rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/40 [html.theme-sun_&]:bg-[var(--sun-hover)] px-6 py-3 text-lg leading-relaxed text-[var(--text-muted)]">
            {bodyText}
          </p>
        )}
        {footer && <div className="text-sm text-[var(--text-muted)]">{footer}</div>}
      </div>

      <div className="relative mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {confirmActions.map((a) => (
          <button key={a.key} type="button" onClick={a.onClick} className={`sm:col-span-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-6 py-4 text-2xl font-bold ${a.className}`}>
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={onDone}
          className="sm:col-span-3 flex cursor-pointer items-center justify-center gap-2 rounded-2xl px-6 py-4 text-2xl font-bold bg-[var(--alert-accent)] text-black [html.theme-sun_&]:bg-[var(--alert-ink)] [html.theme-sun_&]:text-white transition-transform active:scale-[0.98]"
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
              className="cursor-pointer rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black/40 [html.theme-sun_&]:bg-[#ffffff] px-3 py-3.5 text-lg font-semibold text-[var(--text-primary)] hover:border-white/25 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] transition-colors"
            >
              {snoozeLabel(m)}
            </button>
          ))}
      </div>
    </div>
  );
};
