import { ChevronLeft, Package } from 'lucide-react';
import type { MedRowModel } from '../../dashboard/medCardModel';
import { DoseChipsToday } from './DoseChipsToday';
import { MedBadge } from './MedBadge';

interface MedRowProps {
  name: string;
  row: MedRowModel;
  onOpen: () => void;
  onStock: () => void;
  onToggle: (doseKey: string) => void;
}

export function MedRow({ name, row, onOpen, onStock, onToggle }: MedRowProps) {
  const { badgeState, todayDoses, stock } = row;
  return (
    <article dir="rtl" aria-label={name} className="min-w-0 rounded-2xl border border-hairline bg-well p-3">
      <button type="button" onClick={onOpen} aria-haspopup="dialog" aria-label={`تفاصيل ${name}`}
        className="dr-press dr-press--flat flex min-h-11 w-full items-center justify-between gap-3 text-start">
        <span className="grid min-w-0 gap-1">
          <MedBadge state={badgeState} />
          <bdi className="text-base font-semibold leading-relaxed text-ink [overflow-wrap:anywhere]">{name}</bdi>
        </span>
        <ChevronLeft aria-hidden="true" className="size-4 shrink-0 text-[var(--text-muted)]" />
      </button>
      {todayDoses.length > 0 && (
        <DoseChipsToday className="mt-3" doses={todayDoses} onToggle={onToggle} />
      )}
      {stock && (
        <button type="button" onClick={onStock} aria-haspopup="dialog" aria-label={`تعديل مخزون ${name}، المتبقي ${stock.remaining}`}
          className="dr-press dr-press--flat mt-3 flex min-h-11 w-full flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2 text-xs">
          <span className="inline-flex items-center gap-2 text-[var(--text-muted)]">
            <Package aria-hidden="true" className="size-4" /> المخزون
          </span>
          <span className={stock.isLow ? 'text-[var(--dr-warning-ink)]' : 'text-ink'}>
            {stock.remaining === 0 ? 'نفد المخزون' : <>
              {stock.isLow ? 'أوشك على النفاد · ' : 'متبقي '}
              <bdi dir="ltr" className="font-mono-tabular">{stock.remaining}</bdi> جرعة
            </>}
          </span>
        </button>
      )}
    </article>
  );
}
