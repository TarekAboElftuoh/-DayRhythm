import { ChevronLeft, Package } from 'lucide-react';
import type { MedRowModel } from '../../dashboard/medCardModel';
import { DoseChipsToday } from './DoseChipsToday';
import { AR_DOSE, arCount } from '../../../utils/arCount';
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
    <article dir="rtl" aria-label={name} className="min-w-0 rounded-2xl border border-hairline bg-well px-2 py-1">
      <button type="button" onClick={onOpen} aria-haspopup="dialog" aria-label={`تفاصيل ${name}`}
        className="dr-press dr-press--flat flex min-h-11 w-full items-center justify-between gap-3 text-start">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <bdi className="text-sm font-medium leading-6 text-ink [overflow-wrap:anywhere]">{name}</bdi>
          <MedBadge state={badgeState} />
        </span>
        <ChevronLeft aria-hidden="true" className="size-4 shrink-0 text-[var(--text-muted)]" />
      </button>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {todayDoses.length > 0 && (
          <DoseChipsToday className="min-w-0" doses={todayDoses} onToggle={onToggle} />
        )}
        {stock && (
          <button type="button" onClick={onStock} aria-haspopup="dialog" aria-label={`تعديل مخزون ${name}، المتبقي ${stock.remaining}`}
            className="dr-press dr-press--flat ms-auto inline-flex min-h-11 min-w-11 items-center justify-center gap-1 text-[13px]">
            <span className="inline-flex items-center gap-2 text-[var(--text-muted)]">
              <Package aria-hidden="true" className="size-4" />
            </span>
            <span className={stock.isLow ? 'text-[var(--dr-warning-ink)]' : 'text-ink'}>
              {stock.remaining === 0 ? 'نفد المخزون' : <>
                {stock.isLow ? 'منخفض · ' : 'متبقي '}
                <bdi className="font-mono-tabular">{arCount(stock.remaining, AR_DOSE)}</bdi>
              </>}
            </span>
          </button>
        )}
      </div>
    </article>
  );
}
