import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { BackgroundGridItem } from './types';
import { MedDoseButtons } from './MedDoseButtons';
import { FluentEmoji } from '../FluentEmoji';
import { DOCKED_PILL_PX } from './timelineColumns';

/** A system pill docked inside a user card (envelop case). Positioned relative to the card. */
export interface DockedSystemView {
  key: string;
  item: BackgroundGridItem;
  relTopPx: number;
  isNow: boolean;
}

const DOCKED_PILL_WIDTH_PX = 76;
/** Left-side room kept clear on the host card: pill width + inset + breathing gap. */
export const DOCKED_RESERVE_PX = DOCKED_PILL_WIDTH_PX + 3 + 6;

/** Docked system pills: inset on the trailing edge, border of the host stays continuous. */
export const DockedSystemPills: React.FC<{ pills?: DockedSystemView[]; language: AppLanguage }> = ({ pills, language }) => (
  <>
    {pills?.map((d) => (
      <div
        key={d.key}
        aria-label={`${d.item.title} (${formatMinutes12h(d.item.startMin, language)} – ${formatMinutes12h(d.item.endMin, language)})`}
        style={{
          top: `${d.relTopPx}px`,
          height: `${DOCKED_PILL_PX}px`,
          width: `${DOCKED_PILL_WIDTH_PX}px`,
          insetInlineEnd: '3px',
          borderRadius: '10px 4px 4px 10px',
        }}
        className={`pointer-events-none select-none absolute z-10 flex items-center justify-center gap-1 border border-dashed bg-black [html.theme-sun_&]:bg-white px-1 opacity-80 ${
          d.isNow ? 'border-teal-300/35' : 'border-teal-900/70'
        }`}
      >
        {d.item.med ? <MedDoseButtons med={d.item.med} title={d.item.title} compact /> : (
          <FluentEmoji emoji={d.item.emoji} size={12} className="shrink-0" />
        )}
        <span className="font-mono-tabular font-digits text-xs leading-none text-[var(--text-muted)] whitespace-nowrap">
          {formatMinutes12h(d.item.startMin, language)}
        </span>
      </div>
    ))}
  </>
);
