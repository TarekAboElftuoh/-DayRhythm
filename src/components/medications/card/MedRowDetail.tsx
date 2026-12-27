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

  return (
    <div
      dir="rtl"
      className={`flex flex-col gap-3 border-t border-hairline px-3 py-3 ${className}`.trim()}
    >
      {todayDoses.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="dr-phone-meta text-[13px] font-medium text-[var(--text-muted)]">جرعات اليوم</span>
          <DoseChipsToday doses={todayDoses} onToggle={onToggleDose} />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="dr-phone-meta text-[13px] font-medium text-[var(--text-muted)]">آخر <bdi dir="ltr">7</bdi> أيام</span>
        <WeekStrip cells={weekCells} onToggle={onToggleWeekDay} />
      </div>

      {hasStock && stock && (
        <StockGauge
          remaining={stock.remaining}
          total={stock.total}
          daysLeft={stock.daysLeft}
          expanded
        />
      )}
      {buyLabel && <p className="dr-phone-meta text-[13px] text-ink">{buyLabel}</p>}

      {safety && <MedSafetyDetails safety={safety} />}

      {note && note.trim().length > 0 && (
        <p className="dr-phone-meta text-[13px] leading-relaxed text-[var(--text-muted)]">{note}</p>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <GlassButton size="sm" variant="default" onClick={onEdit} className="min-h-[44px]">
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>تعديل</span>
          </GlassButton>
          {onBuy && (
            <button
              type="button"
              onClick={onBuy}
              className={`dr-press dr-press--chip inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 dr-phone-meta text-[13px] font-semibold cursor-pointer ${
                isLow
                  ? 'border-amber-400/35 bg-amber-400/12 text-amber-300 hover:bg-amber-400/20 sun:border-amber-700/35 sun:bg-amber-500/12 sun:text-amber-900 sun:hover:bg-amber-500/20'
                  : 'border-[var(--dr-aqua)]/30 bg-[var(--dr-aqua)]/12 text-[var(--dr-ink-on-wash)] hover:bg-[var(--dr-aqua)]/20'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>شراء</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onDelete}
          className="dr-press dr-press--chip inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-rose-400/35 px-3.5 dr-phone-meta text-[13px] font-semibold text-rose-300 sun:border-rose-800/35 sun:text-rose-800 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>حذف</span>
        </button>
      </div>
    </div>
  );
}
