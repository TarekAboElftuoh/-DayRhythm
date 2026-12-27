import { FormSection } from './FormSection';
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

const CHIP = 'dr-press dr-press--chip min-h-[44px] min-w-[44px] inline-flex flex-col items-center justify-center rounded-xl border border-hairline bg-well px-1.5 py-1 dr-phone-meta text-xs font-semibold text-ink hover:border-[var(--dr-aqua)]/45 hover:text-[var(--dr-aqua)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

/** Stock stepper: `NumberScrub`, one quick-add row (-1, +1, strip, pack), custom sizes via gear, `تتبّع المخزون` switch. */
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
    <div dir="rtl" className={`min-w-0 ${className}`.trim()}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <span className="dr-phone-meta text-xs font-medium text-[var(--text-muted)]">
          تتبّع المخزون
        </span>
        <GlassSwitch
          checked={!isUntracked}
          ariaLabel="تتبّع المخزون"
          onChange={(checked) => {
            haptic('tick');
            onChange(checked ? clampStock(packSize) : -1);
          }}
        />
      </div>

      <FormSection show={!isUntracked}>
        <div className="space-y-2 pt-2">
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

          <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="grid flex-1 grid-cols-4 gap-1.5">
              <button type="button" disabled={safeValue <= MIN_STOCK} onClick={() => addAmount(-1)} className={CHIP}>
                <bdi dir="ltr" className="font-mono-tabular tabular-nums">-1</bdi>
              </button>
              <button type="button" disabled={safeValue >= MAX_STOCK} onClick={() => addAmount(1)} className={CHIP}>
                <bdi dir="ltr" className="font-mono-tabular tabular-nums">+1</bdi>
              </button>
              <button type="button" disabled={safeValue >= MAX_STOCK} onClick={() => addAmount(stripSize)} className={CHIP}>
                <span className="dr-phone-meta text-xs font-medium leading-tight">شريط</span>
                <bdi dir="ltr" className="font-mono-tabular dr-phone-meta text-[11px] leading-tight opacity-70 tabular-nums">+{stripSize}</bdi>
              </button>
              <button type="button" disabled={safeValue >= MAX_STOCK} onClick={() => addAmount(packSize)} className={CHIP}>
                <span className="dr-phone-meta text-xs font-medium leading-tight">علبة</span>
                <bdi dir="ltr" className="font-mono-tabular dr-phone-meta text-[11px] leading-tight opacity-70 tabular-nums">+{packSize}</bdi>
              </button>
            </div>
            {canEditSizes && (
              <button
                type="button"
                aria-label="تخصيص أحجام العلبة والشريط"
                aria-expanded={sizesOpen}
                onClick={() => setSizesOpen((o) => !o)}
                className="dr-press dr-press--chip inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-ink cursor-pointer"
              >
                <Settings2 aria-hidden="true" strokeWidth={1.75} className="h-4 w-4" />
              </button>
            )}
          </div>

          <FormSection show={sizesOpen && canEditSizes}>
            <div className="mt-2 space-y-2 rounded-2xl border border-hairline p-3">
              {onChangePackSize && (
                <NumberScrub value={packSize} min={1} max={MAX_PACK} unit="علبة" label="حجم العلبة" onChange={onChangePackSize} />
              )}
              {onChangeStripSize && (
                <NumberScrub value={stripSize} min={1} max={MAX_STRIP} unit="شريط" label="حجم الشريط" onChange={onChangeStripSize} />
              )}
            </div>
          </FormSection>
          </div>
        </div>
      </FormSection>
    </div>
  );
};
