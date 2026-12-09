import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';

const arabicNumber = new Intl.NumberFormat('ar-EG');

function summaryLabel(total: number): string {
  if (total === 1) return 'عنصر واحد يحتاج توظيف';
  if (total === 2) return 'عنصران يحتاجان توظيف';
  return `${arabicNumber.format(total)} ${total <= 10 ? 'عناصر' : 'عنصراً'} تحتاج توظيف`;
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
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <div className="flex items-center gap-2" dir="rtl">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={onToggle}
        className="flex min-h-[44px] min-w-[44px] flex-1 cursor-pointer items-center gap-2 rounded-xl text-start text-xs font-bold text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] sm:text-sm"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/10 text-amber-300 [html.theme-sun_&]:text-amber-800">
          <AlertTriangle aria-hidden="true" strokeWidth={1.75} className="size-4" />
        </span>
        <span className="flex-1">{summaryLabel(totalCount)}</span>
        <Chevron aria-hidden="true" className="size-4 shrink-0" />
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
          <span className="rounded-full bg-current/10 px-1 tabular-nums">
            {arabicNumber.format(placeableCount)}
          </span>
        </GlassButton>
      )}
    </div>
  );
}
