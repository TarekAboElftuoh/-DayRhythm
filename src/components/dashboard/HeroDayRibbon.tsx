import React from 'react';
import type { AppLanguage, PrayerTimeItem } from '../../types/dayrhythm';
import { dayPct, ribbonSegment, type RibbonSpan } from './dayRibbonGeometry';

/** The whole civil day, start to end in reading order: prayer ticks, the current or next event, and now. */
export const HeroDayRibbon: React.FC<{
  language: AppLanguage;
  nowMinutes: number;
  prayers: readonly PrayerTimeItem[];
  span: RibbonSpan | null;
  className?: string;
}> = ({ language, nowMinutes, prayers, span, className = '' }) => {
  const segment = span ? ribbonSegment(span, nowMinutes) : null;
  const origin = language === 'ar' ? 'origin-right' : 'origin-left';
  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className={`relative h-2 w-full ${className}`}
      role="progressbar"
      aria-label={language === 'ar' ? 'تقدم الحدث' : 'Event progress'}
      aria-valuenow={Math.round((segment?.progress ?? 0) * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0.5 h-1 rounded-full bg-[var(--dr-aqua)]/10 sun:bg-track" />
      {prayers.filter((p) => p.isObligatory).map((p) => (
        <span
          key={p.id}
          data-ribbon="prayer"
          aria-hidden="true"
          className="absolute inset-y-0 w-px bg-[var(--text-muted)]/70"
          style={{ insetInlineStart: `${dayPct(p.adhanMinutes)}%` }}
        />
      ))}
      {segment?.pieces.map((piece) => (
        <span
          key={piece.startPct}
          data-ribbon="event"
          aria-hidden="true"
          className={`absolute top-0.5 h-1 overflow-hidden rounded-full ${span?.running ? 'bg-[var(--dr-aqua)]/35' : 'bg-[var(--dr-aqua)]'}`}
          style={{ insetInlineStart: `${piece.startPct}%`, width: `${piece.widthPct}%` }}
        >
          {span?.running && (
            <span
              data-ribbon="fill"
              className={`block h-full w-full bg-[var(--dr-aqua)] transition-transform duration-[600ms] ease-out motion-reduce:transition-none ${origin}`}
              style={{ transform: `scaleX(${piece.fill})` }}
            />
          )}
        </span>
      ))}
      <span
        data-ribbon="now"
        aria-hidden="true"
        className="absolute top-0 -ms-1 size-2 rounded-full bg-ink"
        style={{ insetInlineStart: `${dayPct(nowMinutes)}%` }}
      />
    </div>
  );
};
