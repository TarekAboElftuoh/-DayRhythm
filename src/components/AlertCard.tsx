import React from 'react';
import { BellOff, Clock, X } from 'lucide-react';
import { AlertCardLarge } from './AlertCardLarge';
import { FluentEmoji } from './FluentEmoji';
import { ALERT_ICON_BADGE, alertAccent, AlertMetaRow, ALERT_PRIMARY, isAdhanAlert, snoozeLabel, type AlertCardProps } from './alertCardParts';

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
    className = '',
  } = props;
  const bodyText = data.description;

  return (
    <div
      dir="rtl"
      role="alert"
      aria-live="assertive"
      className={`glass-elevated relative isolate overflow-hidden rounded-2xl text-start font-[Cairo,system-ui,sans-serif] text-ink ${alertAccent(data)} ${className}`}
    >
      {typeof progressPct === 'number' && (
        <div className="relative h-1 w-full bg-track overflow-hidden">
          <div
            className="h-full w-full origin-right transition-transform duration-1000 ease-linear"
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})`, background: 'var(--alert-ink)' }}
          />
        </div>
      )}

      <div className="relative space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          {data.emoji && (
            <div className={`${ALERT_ICON_BADGE} mt-0.5 h-11 w-11 rounded-2xl`}>
              <FluentEmoji emoji={data.emoji} size={26} />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <AlertMetaRow data={data} countdownText={countdownText} queuedCount={queuedCount} className="text-xs" />
            <p className="mt-1 break-words text-sm font-bold leading-snug text-ink">{data.title || 'تنبيه إيقاع اليوم'}</p>
            {bodyText && (
              <p className="mt-2 whitespace-pre-line break-words rounded-xl border border-hairline bg-veil/40 sun:bg-[var(--sun-hover)] px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)]">
                {bodyText}
              </p>
            )}
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] shrink-0 dr-press dr-press--chip cursor-pointer items-center justify-center rounded-xl p-2 text-[var(--text-muted)] hover:bg-ink/10 sun:hover:bg-[var(--sun-hover)] hover:text-ink"
              aria-label="إغلاق التنبيه"
              title="إغلاق وإيقاف الصوت على أجهزتك"
            >
              <X strokeWidth={1.75} className="h-4 w-4" />
            </button>
          )}
        </div>

        {footer && <div className="mt-4 text-sm text-[var(--text-muted)]">{footer}</div>}

        <div className="relative flex flex-col gap-2 md:flex-row md:flex-wrap md:justify-end">
          {confirmActions.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={a.onClick}
              className={`flex min-h-[44px] w-full md:w-auto dr-press cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${a.className}`}
            >
              {a.icon}
              <span>{a.label}</span>
            </button>
          ))}
          {onSnooze && !isAdhanAlert(data) && (
            <button
              type="button"
              onClick={() => onSnooze(snoozeMinutes)}
              className="flex min-h-[44px] w-full md:w-auto dr-press cursor-pointer items-center justify-center gap-1 rounded-xl border border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/12 px-3 py-2 text-xs font-bold text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/22"
            >
              <Clock strokeWidth={1.75} className="h-4 w-4" />
              <span>{snoozeLabel(snoozeMinutes)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDone}
            className={`flex min-h-[44px] w-full md:w-auto dr-press cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-bold ${doneClassName ?? ALERT_PRIMARY}`}
          >
            {doneIcon ?? (data.isContinuous && <BellOff strokeWidth={1.75} className="h-4 w-4" />)}
            <span>{doneLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
