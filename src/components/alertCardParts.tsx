import React from 'react';
import { Bell, Droplets } from 'lucide-react';
import { labelRepeatsTitle } from './alertNameDedupe';
import { TimeText } from './ui/TimeText';

/** Pure-data view of an alert; both the in-app overlay and the Windows WebView2 card map into this. */
export interface AlertCardData {
  title: string;
  /** The alerted item's own glyph; absent or empty draws nothing. */
  emoji?: string;
  description?: string;
  sourceLabel: string;
  time12h: string;
  isAdhan?: boolean;
  isWater?: boolean;
  isWakeElectrolyte?: boolean;
  isMedication?: boolean;
  isContinuous?: boolean;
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
  /** Extra actions rendered before snooze + done; never a second button for what "done" does. */
  confirmActions?: AlertCardAction[];
  doneLabel?: string;
  doneIcon?: React.ReactNode;
  /** Compact card only: replaces the done button's colours. */
  doneClassName?: string;
  onDone: () => void;
  onSnooze?: (minutes: number) => void;
  /** Extra snooze presets (large size shows 5/10/15). */
  snoozePresets?: number[];
  onClose?: () => void;
  /** Locks action buttons after the first tap to prevent duplicate triggers. */
  disabled?: boolean;
  /** Footer line (e.g. elapsed time on the big card). */
  footer?: React.ReactNode;
  className?: string;
}

export const ALERT_PRIMARY = 'bg-[var(--alert-accent)] text-on-accent';

export function alertAccent(data: AlertCardData): string {
  if (data.isWakeElectrolyte) return '[--alert-accent:#fbbf24] sun:[--alert-accent:var(--dr-warning)] [--alert-ink:#fbbf24] sun:[--alert-ink:#854d0e]';
  if (data.isWater) return '[--alert-accent:#38bdf8] sun:[--alert-accent:#075985] [--alert-ink:#7dd3fc] sun:[--alert-ink:#075985]';
  if (data.isMedication) return '[--alert-accent:#fb7185] sun:[--alert-accent:var(--dr-danger)] [--alert-ink:#fda4af] sun:[--alert-ink:#9f1239]';
  return '[--alert-accent:#7fffd4] sun:[--alert-accent:var(--dr-aqua)] [--alert-ink:var(--dr-aqua)] sun:[--alert-ink:var(--dr-ink-on-wash)]';
}

export const ALERT_ICON_BADGE =
  'inline-flex shrink-0 items-center justify-center border border-[color-mix(in_srgb,var(--alert-ink)_28%,transparent)] bg-[color-mix(in_srgb,var(--alert-ink)_10%,transparent)]';

export function isAdhanAlert(data: Pick<AlertCardData, 'isAdhan' | 'title' | 'sourceLabel'>): boolean {
  // The secondary-screen payload can supply display text without the alert category.
  return data.isAdhan ?? (data.sourceLabel === 'مواقيت الصلاة' ||
    /(?:^|\s)(?:الأذان|أذان|اذان|adhan)(?=\s|$)/i.test(data.title));
}

export function snoozeLabel(minutes: number): string {
  if (minutes === 1) return 'تأجيل دقيقة واحدة';
  if (minutes === 2) return 'تأجيل دقيقتين';
  return `تأجيل ${minutes} ${minutes >= 3 && minutes <= 10 ? 'دقائق' : 'دقيقة'}`;
}

/** Source · time · countdown · queued count. */
export const AlertMetaRow: React.FC<{
  data: AlertCardData;
  countdownText?: string;
  queuedCount?: number;
  className: string;
}> = ({ data, countdownText, queuedCount, className }) => (
  <div className={`flex flex-wrap items-center gap-2 ${className}`}>
    {!labelRepeatsTitle(data.sourceLabel, data.title) && (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--alert-ink)_24%,transparent)] bg-[color-mix(in_srgb,var(--alert-ink)_10%,transparent)] px-2.5 py-0.5 font-semibold text-[var(--alert-ink)]">
        {data.isWater ? <Droplets strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" /> : <Bell strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" />}
        <span>{data.sourceLabel}</span>
      </span>
    )}
    {data.time12h && (
      <>
        {!labelRepeatsTitle(data.sourceLabel, data.title) && <span className="text-[var(--text-muted)]">·</span>}
        <TimeText className="font-mono-tabular font-semibold text-ink" value={data.time12h} />
      </>
    )}
    {countdownText && !data.isContinuous && (
      <>
        <span className="text-[var(--text-muted)]">·</span>
        <bdi dir="ltr" className="font-mono-tabular text-[var(--text-muted)]">{countdownText}</bdi>
      </>
    )}
    {typeof queuedCount === 'number' && queuedCount > 0 && (
      <span className="rounded-full border border-hairline bg-veil/60 sun:bg-well px-2 py-0.5 text-xs font-semibold text-ink">
        <bdi dir="ltr">+{queuedCount}</bdi> في الانتظار
      </span>
    )}
  </div>
);
