import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';

/** "09:00–09:20 ص": the period is written once when both ends share it. */
function compactRange(startMin: number, endMin: number, language: AppLanguage): string {
  const start = formatMinutes12h(startMin, language);
  if (endMin <= startMin) return start;
  const end = formatMinutes12h(endMin, language);
  const [clock, period] = start.split(' ');
  return `${end.endsWith(` ${period}`) ? clock : start}–${end}`;
}

interface MetaProps {
  item: DayTimelinePlacedItem;
  language: AppLanguage;
  compact: boolean;
  micro: boolean;
}

// Query the available content width after lane splitting and docked pill padding.
export function TimeBlockMeta({ item, language, compact, micro }: MetaProps) {
  return (
    <>
      {compact && (
        <span className="hidden @[280px]:inline shrink-0 font-mono-tabular font-digits text-[11px] leading-4 text-[var(--text-muted)]">
          <bdi dir="ltr">{compactRange(item.startMin, item.endMin, language)}</bdi>
        </span>
      )}
      <span className={`hidden @[160px]:inline shrink-0 rounded-full border border-[var(--border-locked)] font-mono-tabular font-digits font-semibold text-[var(--text-muted)] ${
        micro ? 'px-1 text-[11px] leading-4' : 'px-2 text-xs leading-4'
      }`}>
        {item.durationMin > 0 ? formatDurationAr(item.durationMin) : (language === 'ar' ? 'موعد' : <bdi dir="ltr">Point</bdi>)}
      </span>
    </>
  );
}

export function TimeBlockDetails({ item, language, className = '' }: Pick<MetaProps, 'item' | 'language'> & { className?: string }) {
  return (
    <div className={`mt-1 hidden @[120px]:flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] ${className}`}>
      <span className="font-mono-tabular truncate">
        <bdi dir="ltr">{formatMinutes12h(item.startMin, language)}</bdi> – <bdi dir="ltr">{formatMinutes12h(item.endMin, language)}</bdi>
      </span>
      {item.subtitleAr && !item.subtitleAr.includes('@') && <span className="truncate"><bdi>{item.subtitleAr}</bdi></span>}
    </div>
  );
}
