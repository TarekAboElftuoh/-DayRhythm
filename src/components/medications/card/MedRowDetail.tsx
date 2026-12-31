import React from 'react';
import { Pencil, ShoppingBag, Trash2 } from 'lucide-react';
import { GlassButton } from '../../ui/GlassButton';
import { DoseChipsToday, type DoseChip } from './DoseChipsToday';
import { MedSafetyDetails, type MedSafetyViewModel } from './MedSafetyDetails';
import { StockGauge } from './StockGauge';
import { WeekStrip, type WeekCell } from './WeekStrip';

export interface MedRowStock {
  remaining: number;
  total: number;
  daysLeft: number;
  isLow?: boolean;
}

export interface MedRowDetailProps {
  todayDoses: ReadonlyArray<DoseChip>;
  onToggleDose: (doseId: string) => void;
  weekCells: ReadonlyArray<WeekCell>;
  onToggleWeekDay: (dateIso: string) => void;
  stock?: MedRowStock | null;
  buyLabel?: string;
  safety?: MedSafetyViewModel;
  note?: string;
  onBuy?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  className?: string;
}

/** Medication details: today's doses, 7-day backfill, stock gauge, and edit/delete actions. */
export function MedRowDetail({
  todayDoses,
  onToggleDose,
  weekCells,
  onToggleWeekDay,
  stock,
  buyLabel,
  safety,
  note,
  onBuy,
  onEdit,
  onDelete,
  className = '',
}: MedRowDetailProps): React.ReactElement {
  const hasStock = Boolean(stock && stock.remaining >= 0);
  const isLow = Boolean(hasStock && stock && (stock.isLow ?? stock.daysLeft <= 7));

  const due = todayDoses.filter((d) => !d.skipped);
  const progress = due.length > 1 ? `${due.filter((d) => d.taken).length}/${due.length}` : undefined;

  return (
    <div
      dir="rtl"
      className={`flex flex-col gap-3.5 border-t border-hairline px-3 py-3 ${className}`.trim()}
    >
      {todayDoses.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="dr-phone-meta text-[13px] font-bold! text-ink">جرعات اليوم</span>
          <DoseChipsToday doses={todayDoses} onToggle={onToggleDose} />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="dr-phone-meta text-[13px] font-bold! text-ink">آخر <bdi dir="ltr">7</bdi> أيام</span>
        <WeekStrip cells={weekCells} onToggle={onToggleWeekDay} todayProgress={progress} />
      </div>

      {hasStock && stock && (
        <StockGauge remaining={stock.remaining} total={stock.total} daysLeft={stock.daysLeft} low={isLow || stock.daysLeft <= 7} buyLabel={buyLabel} />
      )}

      {safety && <MedSafetyDetails safety={safety} />}

      {note && note.trim().length > 0 && (
        <p className="dr-phone-meta text-[13px] leading-relaxed text-[var(--text-muted)]">{note}</p>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <GlassButton onClick={onEdit}>
            <Pencil className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>تعديل</span>
          </GlassButton>
          {onBuy && (
            <GlassButton variant="primary" onClick={onBuy}>
              <ShoppingBag className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>شراء</span>
            </GlassButton>
          )}
        </div>

        <GlassButton variant="danger" onClick={onDelete}>
          <Trash2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>حذف</span>
        </GlassButton>
      </div>
    </div>
  );
}
