import React from 'react';
import { Bell, Droplets } from 'lucide-react';

/** Pure-data view of an alert; both the in-app overlay and the Windows WebView2 card map into this. */
export interface AlertCardData {
  emoji: string;
  title: string;
  description?: string;
  sourceLabel: string;
  time12h: string;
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

export function alertAccent(data: AlertCardData): { accent: string; accentText: string } {
  if (data.isWakeElectrolyte) return { accent: '#FBBF24', accentText: 'text-[#FBBF24]' };
  if (data.isWater) return { accent: '#38BDF8', accentText: 'text-sky-300' };
  if (data.isMedication) return { accent: '#FB7185', accentText: 'text-rose-300' };
  return { accent: '#7FFFD4', accentText: 'text-[var(--dr-aqua)]' };
}

/** Source · time · countdown · queued count. */
export const AlertMetaRow: React.FC<{
  data: AlertCardData;
  countdownText?: string;
  queuedCount?: number;
  className: string;
}> = ({ data, countdownText, queuedCount, className }) => (
  <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
    <span className={`inline-flex items-center gap-1 font-bold ${alertAccent(data).accentText}`}>
      {data.isWater ? <Droplets strokeWidth={1.75} className="h-4 w-4" /> : <Bell strokeWidth={1.75} className="h-4 w-4" />}
      <span>{data.sourceLabel}</span>
    </span>
    {data.isWakeElectrolyte && (
      <span className="rounded-full border border-[#FBBF24]/45 bg-[#FBBF24]/15 px-1.5 py-0.5 text-xs font-bold text-[#FBBF24]">
        ⚡ كوب الاستيقاظ
      </span>
    )}
    {data.time12h && (
      <>
        <span className="text-[var(--text-muted)]">·</span>
        <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">{data.time12h}</span>
      </>
    )}
    {countdownText && !data.isContinuous && (
      <>
        <span className="text-[var(--text-muted)]">·</span>
        <span className="font-mono-tabular text-[var(--text-muted)]">{countdownText}</span>
      </>
    )}
    {typeof queuedCount === 'number' && queuedCount > 0 && (
      <span className="rounded-full border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/15 px-1.5 py-0.5 text-xs font-bold text-[var(--dr-aqua)]">
        +{queuedCount} في الانتظار
      </span>
    )}
  </div>
);
