import type { CSSProperties } from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { FluentEmoji } from '../FluentEmoji';
import { TimeText } from '../ui/TimeText';
import { MedPillButton, MedPillGlyph } from './MedDoseButtons';
import { DOCKED_PILL_PX } from './timelineColumns';
import type { BackgroundGridItem } from './types';

/** Room a card's title keeps free for a capsule beside it. */
export const CAPSULE_RESERVE = 'min(138px, 52%)';

/** A water, medicine or sun item that falls inside one of the user's own cards. */
export function SystemCapsule({ item, isNow, language, style }: {
  item: BackgroundGridItem;
  isNow: boolean;
  language: AppLanguage;
  style: CSSProperties;
}) {
  const time = formatMinutes12h(item.startMin, language);
  return (
    <div
      aria-label={`${item.title} (${time} – ${formatMinutes12h(item.endMin, language)})`}
      style={{ height: `${DOCKED_PILL_PX}px`, ...style }}
      className={`dr-fill-system pointer-events-none absolute flex w-fit select-none items-center gap-1 rounded-full border px-2 text-[11px] leading-4 ${isNow ? 'border-[var(--dr-aqua)]' : 'border-[var(--piece-line)]'}`}
    >
      {item.med ? <MedPillGlyph med={item.med} /> : <FluentEmoji emoji={item.emoji} size={12} className="shrink-0" />}
      <bdi dir="auto" className="block min-w-0 truncate font-medium text-ink">{item.title}</bdi>
      <span className="shrink-0 whitespace-nowrap font-mono-tabular text-[var(--text-muted)]"><TimeText value={time} /></span>
      {item.med && <MedPillButton blockId={item.id} label={item.title} />}
    </div>
  );
}
