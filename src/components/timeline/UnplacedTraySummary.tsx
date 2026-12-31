import { ChevronDown } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

function itemCount(count: number) {
  if (count === 1) return 'عنصر واحد';
  if (count === 2) return 'عنصران';
  return <><bdi dir="ltr">{count}</bdi> {count <= 10 ? 'عناصر' : 'عنصرًا'}</>;
}

/** Shown under the open tray when some items have no suggested time. */
export function NoSuggestedTimeNote({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <p className="mt-2 dr-phone-meta text-xs text-[var(--text-muted)]">
      {count === 1 ? 'عنصر واحد بلا وقت مقترح. اختر له وقتًا يدويًا.' : <>بلا وقت مقترح · {itemCount(count)}. اختر وقتًا لكل عنصر يدويًا.</>}
    </p>
  );
}

interface UnplacedTraySummaryProps {
  totalCount: number;
  placeableCount: number;
  expanded: boolean;
  listId: string;
  onToggle: () => void;
  onOpenAutoPlaceSheet?: () => void;
  isSyncingAutoPlace: boolean;
}

export function UnplacedTraySummary({
  totalCount, placeableCount, expanded, listId, onToggle, onOpenAutoPlaceSheet, isSyncingAutoPlace,
}: UnplacedTraySummaryProps) {
  return (
    <div className="flex items-center gap-2" dir="rtl">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={onToggle}
        className="dr-press flex min-h-[44px] min-w-[44px] flex-1 cursor-pointer items-center gap-2 rounded-xl text-start dr-phone-meta text-xs font-medium text-ink focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] sm:text-sm"
      >
        <span className="flex-1">بانتظار الجدولة · {itemCount(totalCount)}</span>
        <ChevronDown aria-hidden="true" className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {placeableCount > 0 && onOpenAutoPlaceSheet && (
        <GlassButton
          variant="primary"
          size="sm"
          onClick={onOpenAutoPlaceSheet}
          disabled={isSyncingAutoPlace}
          className="shrink-0 whitespace-nowrap"
        >
          توزيع الكل
          {/* The title already counts them all. */}
          {placeableCount !== totalCount && (
            <span className="rounded-full bg-current/10 px-1 tabular-nums">
              <bdi dir="ltr">{placeableCount}</bdi>
            </span>
          )}
        </GlassButton>
      )}
    </div>
  );
}
