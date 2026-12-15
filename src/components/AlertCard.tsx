import React from 'react';
import { BellOff, Check, Clock, X } from 'lucide-react';
import { sameAlertName } from './alertNameDedupe';
import { AlertCardLarge } from './AlertCardLarge';
import { FluentEmoji } from './FluentEmoji';
import {
  ALERT_ICON_BADGE,
  ALERT_PRIMARY,
  AlertMetaRow,
  alertAccent,
  isAdhanAlert,
  snoozeLabel,
  type AlertCardProps,
} from './alertCardParts';

export type { AlertCardAction, AlertCardData, AlertCardProps } from './alertCardParts';

/**
 * Unlocked-screen alert card (mobile + desktop corner toast).
 * Uses live Glass Dashboard surfaces (.glass-elevated outer + .glass-card recessed note well)
 * in both AMOLED and Sun, Formal Arabic RTL, western digits, >=44px targets, and single-fire lock.
 */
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
    disabled = false,
    footer,
    className = '',
  } = props;

  const rawBody = data.description?.trim();
  const bodyText = rawBody && !sameAlertName(rawBody, data.title) ? rawBody : '';
  const showSnooze = Boolean(onSnooze && !isAdhanAlert(data));
  const clampedPct = typeof progressPct === 'number' ? Math.max(0, Math.min(1, progressPct / 100)) : null;

  return (
    <section
      dir="rtl"
      role="alert"
      aria-live="assertive"
      aria-busy={disabled || undefined}
      className={`glass-elevated relative isolate overflow-hidden rounded-2xl text-start font-[Cairo,system-ui,sans-serif] text-ink ${alertAccent(data)} ${className}`}
    >
      {clampedPct !== null && !data.isContinuous && (
        <div className="relative h-0.5 w-full bg-track overflow-hidden" aria-hidden="true">
          <div
            className="h-full w-full origin-right transition-transform duration-1000 ease-linear motion-reduce:transition-none"
            style={{ transform: `scaleX(${clampedPct})`, background: 'var(--alert-ink)' }}
          />
        </div>
      )}

      <div className="relative space-y-3 p-4">
        <div className="flex items-start gap-3">
          {data.emoji && (
            <div className={`${ALERT_ICON_BADGE} h-11 w-11 rounded-2xl`} aria-hidden="true">
              <FluentEmoji emoji={data.emoji} size={24} />
            </div>
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <AlertMetaRow data={data} countdownText={countdownText} queuedCount={queuedCount} className="text-xs" />
            <h2 className="break-words text-[15px] font-bold leading-snug text-ink">
              {data.title || 'تنبيه إيقاع اليوم'}
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              disabled={disabled}
              onClick={onClose}
              className="dr-press dr-press--chip flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors duration-150 hover:bg-ink/10 hover:text-ink sun:hover:bg-[var(--sun-hover)] disabled:pointer-events-none disabled:opacity-50"
              aria-label="إغلاق التنبيه"
              title="إغلاق وإيقاف الصوت"
            >
              <X strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {bodyText && (
          <p className="glass-card whitespace-pre-line break-words rounded-xl px-3 py-2 text-xs leading-relaxed text-[var(--text-muted)]">
            {bodyText}
          </p>
        )}

        {footer && <div className="text-xs text-[var(--text-muted)]">{footer}</div>}

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {confirmActions.map((a) => (
            <button
              key={a.key}
              type="button"
              disabled={disabled}
              onClick={a.onClick}
              className={`dr-press flex min-h-[44px] flex-1 basis-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-[13px] font-bold disabled:pointer-events-none disabled:opacity-60 ${a.className}`}
            >
              {a.icon}
              <span>{a.label}</span>
            </button>
          ))}

          <button
            type="button"
            disabled={disabled}
            onClick={onDone}
            className={`dr-press flex min-h-[44px] min-w-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-[13px] font-bold transition-opacity duration-150 disabled:pointer-events-none disabled:opacity-60 ${doneClassName ?? ALERT_PRIMARY}`}
          >
            {doneIcon ?? (data.isContinuous
              ? <BellOff strokeWidth={1.75} className="h-4 w-4 shrink-0" aria-hidden="true" />
              : <Check strokeWidth={2} className="h-4 w-4 shrink-0" aria-hidden="true" />)}
            <span>{doneLabel}</span>
          </button>

          {showSnooze && onSnooze && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSnooze(snoozeMinutes)}
              className="dr-press flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-hairline bg-veil/50 px-3.5 py-2 text-[13px] font-semibold text-ink transition-colors duration-150 hover:border-ink/25 hover:bg-veil/80 sun:bg-well sun:hover:bg-[var(--sun-hover)] disabled:pointer-events-none disabled:opacity-60"
            >
              <Clock strokeWidth={1.75} className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span>{snoozeLabel(snoozeMinutes)}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
