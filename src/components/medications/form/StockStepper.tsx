import React, { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { GlassSwitch } from '../../ui/GlassSwitch';
import { NumberScrub } from '../../ui/scrub/NumberScrub';

const MIN_STOCK = 0;
const MAX_STOCK = 500;
const MAX_PACK = 500;
const MAX_STRIP = 100;

const clampStock = (n: number): number => Math.max(MIN_STOCK, Math.min(MAX_STOCK, Math.round(n)));

export interface StockStepperProps {
  /** -1 indicates untracked; 0..500 indicates tracked remaining doses. */
  value: number;
  onChange: (next: number) => void;
  packSize?: number;
  stripSize?: number;
  onChangePackSize?: (n: number) => void;
  onChangeStripSize?: (n: number) => void;
  unit?: string;
  className?: string;
}

const CHIP = 'min-h-[44px] min-w-[44px] inline-flex flex-col items-center justify-center rounded-xl border border-white/10 bg-black/60 px-1.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/45 hover:text-[var(--dr-aqua)] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03] [html.theme-sun_&]:hover:border-[#0a7a61]/45 [html.theme-sun_&]:hover:text-[#0a6650]! cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors duration-150';

/** Stock stepper: `NumberScrub`, one quick-add row (-1, +1, strip, pack), custom sizes via gear, `غير متتبع` switch. */
export const StockStepper: React.FC<StockStepperProps> = ({
  value,
  onChange,
  packSize = 30,
  stripSize = 10,
  onChangePackSize,
  onChangeStripSize,
  unit = 'جرعة',
  className = '',
}) => {
  const [sizesOpen, setSizesOpen] = useState(false);
  const isUntracked = value < 0;
  const safeValue = isUntracked ? 0 : clampStock(value);
  const canEditSizes = onChangePackSize !== undefined || onChangeStripSize !== undefined;

  const addAmount = (delta: number) => {
    haptic('tick');
    onChange(clampStock(safeValue + delta));
  };

  return (
    <div dir="rtl" className={`space-y-3 ${className}`.trim()}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[var(--text-muted)]">
          غير متتبع
        </span>
        <GlassSwitch
          checked={isUntracked}
          ariaLabel="غير متتبع"
          onChange={(checked) => {
            haptic('tick');
            onChange(checked ? -1 : clampStock(packSize));
          }}
        />
      </div>

      {!isUntracked && (
        <div className="space-y-2.5">
          <NumberScrub
            value={safeValue}
            min={MIN_STOCK}
            max={MAX_STOCK}
            step={1}
            unit={unit}
            label="الرصيد المتبقي"
            typedHint
            onChange={(n) => onChange(clampStock(n))}
          />

          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-4 gap-1.5">
              <button type="button" disabled={safeValue <= MIN_STOCK} onClick={() => addAmount(-1)} className={CHIP}>
                <bdi dir="ltr" className="font-mono-tabular tabular-nums">-1</bdi>
              </button>
              <button type="button" disabled={safeValue >= MAX_STOCK} onClick={() => addAmount(1)} className={CHIP}>
                <bdi dir="ltr" className="font-mono-tabular tabular-nums">+1</bdi>
              </button>
              <button type="button" disabled={safeValue >= MAX_STOCK} onClick={() => addAmount(stripSize)} className={CHIP}>
                <span className="text-xs font-medium leading-tight">شريط</span>
                <bdi dir="ltr" className="font-mono-tabular text-[11px] leading-tight opacity-70 tabular-nums">+{stripSize}</bdi>
              </button>
              <button type="button" disabled={safeValue >= MAX_STOCK} onClick={() => addAmount(packSize)} className={CHIP}>
                <span className="text-xs font-medium leading-tight">علبة</span>
                <bdi dir="ltr" className="font-mono-tabular text-[11px] leading-tight opacity-70 tabular-nums">+{packSize}</bdi>
              </button>
            </div>
            {canEditSizes && (
              <button
                type="button"
                aria-label="تخصيص أحجام العلبة والشريط"
                aria-expanded={sizesOpen}
                onClick={() => setSizesOpen((o) => !o)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                <Settings2 aria-hidden="true" strokeWidth={1.75} className="h-4 w-4" />
              </button>
            )}
          </div>

          {sizesOpen && canEditSizes && (
            <div className="space-y-2 rounded-2xl border border-white/10 p-3 [html.theme-sun_&]:border-black/10">
              {onChangePackSize && (
                <NumberScrub value={packSize} min={1} max={MAX_PACK} unit="علبة" label="حجم العلبة" onChange={onChangePackSize} />
              )}
              {onChangeStripSize && (
                <NumberScrub value={stripSize} min={1} max={MAX_STRIP} unit="شريط" label="حجم الشريط" onChange={onChangeStripSize} />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
