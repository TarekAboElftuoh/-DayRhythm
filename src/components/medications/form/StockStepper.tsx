import React from 'react';
import { Package } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { GlassSwitch } from '../../ui/GlassSwitch';
import { NumberScrub } from '../../ui/scrub/NumberScrub';

const MIN_STOCK = 0;
const MAX_STOCK = 500;

const clampStock = (n: number): number => Math.max(MIN_STOCK, Math.min(MAX_STOCK, Math.round(n)));

export interface StockStepperProps {
  /** -1 indicates untracked; 0..500 indicates tracked remaining doses. */
  value: number;
  onChange: (next: number) => void;
  packSize?: number;
  unit?: string;
  className?: string;
}

/**
 * Medication stock stepper using `NumberScrub` (0..500), quick preset chips (+10, +30, علبة),
 * and a `GlassSwitch` for `غير متتبع` (-1).
 */
export const StockStepper: React.FC<StockStepperProps> = ({
  value,
  onChange,
  packSize = 30,
  unit = 'جرعة',
  className = '',
}) => {
  const isUntracked = value < 0;
  const safeValue = isUntracked ? 0 : clampStock(value);

  const addAmount = (delta: number) => {
    haptic('tick');
    onChange(clampStock(safeValue + delta));
  };

  return (
    <div dir="rtl" className={`space-y-3 ${className}`.trim()}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-zinc-300 [html.theme-sun_&]:text-zinc-700">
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

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={safeValue >= MAX_STOCK}
              onClick={() => addAmount(10)}
              className="min-h-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-black/60 text-xs font-semibold text-zinc-200 hover:border-[#7FFFD4]/45 hover:text-[#7FFFD4] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03] [html.theme-sun_&]:text-zinc-800 [html.theme-sun_&]:hover:border-[#0a7a61]/45 [html.theme-sun_&]:hover:text-[#0a7a61] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <bdi dir="ltr" className="font-mono-tabular">+10</bdi>
            </button>

            <button
              type="button"
              disabled={safeValue >= MAX_STOCK}
              onClick={() => addAmount(30)}
              className="min-h-[44px] inline-flex items-center justify-center rounded-xl border border-white/10 bg-black/60 text-xs font-semibold text-zinc-200 hover:border-[#7FFFD4]/45 hover:text-[#7FFFD4] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03] [html.theme-sun_&]:text-zinc-800 [html.theme-sun_&]:hover:border-[#0a7a61]/45 [html.theme-sun_&]:hover:text-[#0a7a61] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <bdi dir="ltr" className="font-mono-tabular">+30</bdi>
            </button>

            <button
              type="button"
              disabled={safeValue >= MAX_STOCK}
              onClick={() => addAmount(packSize)}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-black/60 text-xs font-semibold text-zinc-200 hover:border-[#7FFFD4]/45 hover:text-[#7FFFD4] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03] [html.theme-sun_&]:text-zinc-800 [html.theme-sun_&]:hover:border-[#0a7a61]/45 [html.theme-sun_&]:hover:text-[#0a7a61] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Package strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
              <span>علبة</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
