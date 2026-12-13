import React from 'react';
import { Bell, Droplets } from 'lucide-react';

/** Pure-data view of an alert; both the in-app overlay and the Windows WebView2 card map into this. */
export interface AlertCardData {
  emoji: string;
  title: string;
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
  /** Footer line (e.g. elapsed time on the big card). */
  footer?: React.ReactNode;
  renderEmoji?: (emoji: string, size: number) => React.ReactNode;
  className?: string;
}

export const defaultAlertEmoji = (emoji: string, size: number) => (
  <span style={{ fontSize: size, lineHeight: 1 }} aria-hidden="true">{emoji}</span>
);

export function alertAccent(data: AlertCardData): string {
  if (data.isWakeElectrolyte) return '[--alert-accent:#fbbf24] [--alert-ink:#fbbf24] [html.theme-sun_&]:[--alert-ink:#854d0e]';
  if (data.isWater) return '[--alert-accent:#38bdf8] [--alert-ink:#7dd3fc] [html.theme-sun_&]:[--alert-ink:#075985]';
  if (data.isMedication) return '[--alert-accent:#fb7185] [--alert-ink:#fda4af] [html.theme-sun_&]:[--alert-ink:#9f1239]';
  return '[--alert-accent:#7fffd4] [--alert-ink:var(--dr-aqua)]';
}

export const ALERT_BORDER = 'border-[color-mix(in_srgb,var(--alert-ink)_55%,transparent)]';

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
    <span className={`inline-flex items-center gap-1 font-semibold text-[var(--alert-ink)]`}>
      {data.isWater ? <Droplets strokeWidth={1.75} className="h-4 w-4" /> : <Bell strokeWidth={1.75} className="h-4 w-4" />}
      <span>{data.sourceLabel}</span>
    </span>
    {data.time12h && (
      <>
        <span className="text-[var(--text-muted)]">·</span>
        <bdi dir="ltr" className="font-mono-tabular font-semibold text-[var(--text-primary)]">{data.time12h}</bdi>
      </>
    )}
    {countdownText && !data.isContinuous && (
      <>
        <span className="text-[var(--text-muted)]">·</span>
        <bdi dir="ltr" className="font-mono-tabular text-[var(--text-muted)]">{countdownText}</bdi>
      </>
    )}
    {typeof queuedCount === 'number' && queuedCount > 0 && (
      <span className="rounded-full border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/15 px-2 py-1 text-xs font-semibold text-[var(--dr-aqua)]">
        <bdi dir="ltr">+{queuedCount}</bdi> في الانتظار
      </span>
    )}
  </div>
);
