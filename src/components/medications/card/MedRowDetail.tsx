import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { floatingGlassSurface } from '../../ui/sheetTokens';
import { usePopoverAnchor } from '../../timeline/usePopoverAnchor';
import { MoreHorizontal, Pencil, ShoppingBag, Trash2 } from 'lucide-react';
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
  safety?: MedSafetyViewModel;
  note?: string;
  onBuy?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  className?: string;
}

/** Expanded single-row drawer: today's doses, 7-day backfill, stock gauge, and edit/delete actions. */
export function MedRowDetail({
  todayDoses,
  onToggleDose,
  weekCells,
  onToggleWeekDay,
  stock,
  safety,
  note,
  onBuy,
  onEdit,
  onDelete,
  className = '',
}: MedRowDetailProps): React.ReactElement {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const { anchorStyle, panelStyle } = usePopoverAnchor('block-start');

  useEffect(() => {
    if (!menuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (e.target instanceof Node && !menuRef.current?.contains(e.target) && !menuPanelRef.current?.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const hasStock = Boolean(stock && stock.remaining >= 0);
  const isLow = Boolean(hasStock && stock && (stock.isLow ?? stock.daysLeft <= 7));

  return (
    <div
      dir="rtl"
      className={`flex flex-col gap-3 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 ${className}`.trim()}
    >
      {todayDoses.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-[var(--text-muted)]">جرعات اليوم</span>
          <DoseChipsToday doses={todayDoses} onToggle={onToggleDose} />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">آخر <bdi dir="ltr">7</bdi> أيام</span>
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

      {safety && <MedSafetyDetails safety={safety} />}

      {note && note.trim().length > 0 && (
        <p className="text-xs leading-relaxed text-[var(--text-muted)]">{note}</p>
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
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                isLow
                  ? 'border-amber-400/35 bg-amber-400/12 text-amber-300 hover:bg-amber-400/20 [html.theme-sun_&]:border-amber-700/35 [html.theme-sun_&]:bg-amber-500/12 [html.theme-sun_&]:text-amber-900 [html.theme-sun_&]:hover:bg-amber-500/20'
                  : 'border-[var(--dr-aqua)]/30 bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/20'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>شراء</span>
            </button>
          )}
        </div>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            aria-label="خيارات إضافية"
            style={anchorStyle}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--border-locked)]"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>

          {menuOpen && typeof document !== 'undefined' && createPortal(
            <div
              ref={menuPanelRef}
              role="menu"
              dir="rtl"
              style={panelStyle}
              className={`z-50 mb-1 min-w-[120px] rounded-xl border p-1 ${floatingGlassSurface}`}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete();
                }}
                className="flex min-h-[44px] w-full items-center gap-2 rounded-lg px-3 text-start text-xs font-medium text-rose-300 [html.theme-sun_&]:text-rose-800 transition-colors duration-150 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>حذف</span>
              </button>
            </div>,
            document.body,
          )}
        </div>
      </div>
    </div>
  );
}
