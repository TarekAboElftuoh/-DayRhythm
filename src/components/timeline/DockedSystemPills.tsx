import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { BackgroundGridItem } from './types';
import { MedPillButton, MedPillGlyph } from './MedDoseButtons';
import { FluentEmoji } from '../FluentEmoji';
import { DOCKED_PILL_PX } from './timelineColumns';
import { TimeText } from '../ui/TimeText';

/** A system pill docked inside a user card (envelop case). Positioned relative to the card. */
export interface DockedSystemView {
  key: string;
  item: BackgroundGridItem;
  relTopPx: number;
  isNow: boolean;
}

const DOCKED_PILL_WIDTH_PX = 80;
/** Inline-end room kept clear on the host card: pill width + inset + breathing gap. */
export const DOCKED_RESERVE_PX = DOCKED_PILL_WIDTH_PX + 4 + 4;
export const MED_RESERVE_PX = 124;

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
          width: d.item.med ? MED_RESERVE_PX - 8 : DOCKED_PILL_WIDTH_PX,
          insetInlineEnd: '4px',
        }}
        className={`pointer-events-none select-none absolute z-10 flex items-center justify-center gap-1 border border-dashed bg-[var(--bg-surface)] rounded-e-xl rounded-s px-1 opacity-80 ${
          d.isNow ? 'border-teal-300/35' : 'border-teal-900/70'
        }`}
      >
        {d.item.med ? (
          // The name gets the whole pill; its time is in the sheet and on the ruler.
          <>
            <MedPillGlyph med={d.item.med} />
            <bdi dir="auto" className="block min-w-0 max-w-full truncate text-[11px] leading-4 font-medium text-ink">{d.item.title}</bdi>
            <MedPillButton blockId={d.item.id} label={d.item.title} />
          </>
        ) : (
          <>
            <FluentEmoji emoji={d.item.emoji} size={12} className="shrink-0" />
            <span className="shrink-0 font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 text-[var(--text-muted)] whitespace-nowrap">
              <TimeText value={formatMinutes12h(d.item.startMin, language)} />
            </span>
          </>
        )}
      </div>
    ))}
  </>
);
