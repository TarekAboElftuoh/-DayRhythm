import React from 'react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, PrayerTimeItem } from '../../types/dayrhythm';

const RAIL_PX = 168;
const DOT_PX = 6;

/** Share of daylight elapsed, or null between Maghrib and sunrise. */
export function daylightProgress(prayers: readonly PrayerTimeItem[], nowMin: number): number | null {
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes;
  if (sunrise === undefined || maghrib === undefined || maghrib <= sunrise) return null;
  if (nowMin < sunrise || nowMin > maghrib) return null;
  return (nowMin - sunrise) / (maghrib - sunrise);
}

/** Desktop-only "horizon clock": a calm 12h time over a sunrise to Maghrib hairline. */
export const DesktopClock: React.FC<{
  nowMinutes: number;
  prayers: readonly PrayerTimeItem[];
  language: AppLanguage;
}> = ({ nowMinutes, prayers, language }) => {
  const [digits, period] = formatMinutes12h(Math.floor(nowMinutes), language).split(' ');
  const progress = daylightProgress(prayers, nowMinutes);
  // The dot travels from the start edge (sunrise) to the end edge (Maghrib).
  const offset = (progress ?? 1) * (RAIL_PX - DOT_PX);
  return (
    <div className="flex shrink-0 flex-col items-center gap-1" aria-hidden="true" data-desktop-clock="">
      <div className="flex items-baseline gap-2">
        <bdi
          dir="ltr" key={digits}
          className="font-mono-tabular text-[40px] font-semibold leading-none text-ink transition-opacity duration-[190ms] motion-safe:starting:opacity-0"
        >
          {digits}
        </bdi>
        <span className="text-xs font-medium text-[var(--text-muted)]">{period}</span>
      </div>
      <div className="relative h-1.5 w-[168px]">
        <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--dr-hairline)]" />
        <span
          className={`absolute top-0 size-1.5 rounded-full ${progress === null ? 'bg-[var(--text-muted)]' : 'bg-[var(--dr-aqua)]'}`}
          style={{ insetInlineStart: offset }}
        />
      </div>
    </div>
  );
};
