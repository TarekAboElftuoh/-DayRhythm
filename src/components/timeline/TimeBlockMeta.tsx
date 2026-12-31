import type { AppLanguage } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { formatDurationAr, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { TimeRange, TimeText } from '../ui/TimeText';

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
        <span className="hidden @[280px]:inline shrink-0 font-mono-tabular font-digits dr-phone-micro dr-grid-time text-[11px] leading-4 text-[var(--text-muted)]">
          {item.endMin > item.startMin
            ? <TimeRange from={formatMinutes12h(item.startMin, language)} to={formatMinutes12h(item.endMin, language)} />
            : <TimeText value={formatMinutes12h(item.startMin, language)} />}
        </span>
      )}
      <span className={`hidden @[160px]:inline shrink-0 rounded-full border border-[var(--border-locked)] dr-phone-micro font-mono-tabular font-digits font-semibold text-[var(--text-muted)] ${
        micro ? 'px-1 text-[11px] leading-4' : 'px-2 text-[11px] leading-4'
      }`}>
        {item.durationMin > 0 ? formatDurationAr(item.durationMin) : (language === 'ar' ? 'موعد' : <bdi dir="ltr">Point</bdi>)}
      </span>
    </>
  );
}

/** `timeOnly`: a shared shape has room for the time, not for the note beside it. */
export function TimeBlockDetails({ item, language, timeOnly = false, className = '' }: Pick<MetaProps, 'item' | 'language'> & { timeOnly?: boolean; className?: string }) {
  return (
    <div className={`mt-1 hidden ${timeOnly ? '@[94px]:flex' : '@[120px]:flex'} items-center justify-between gap-2 dr-phone-micro dr-grid-time text-[11px] leading-4 text-[var(--text-muted)] ${className}`}>
      <span className="font-mono-tabular truncate">
        <TimeRange from={formatMinutes12h(item.startMin, language)} to={formatMinutes12h(item.endMin, language)} />
      </span>
      {!timeOnly && item.subtitleAr && !item.subtitleAr.includes('@') && <bdi dir="auto" className="min-w-0 truncate">{item.subtitleAr}</bdi>}
    </div>
  );
}
