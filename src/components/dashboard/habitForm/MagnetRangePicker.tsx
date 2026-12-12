import React from 'react';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { anchorSides } from '../../../engines/rhythm/anchorMatrix';
import type { HabitMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { haptic } from '../../../services/hapticBridge';
import type { MagnetPeriodOption } from './useHabitMagnets';

const CHIP = 'shrink-0 min-h-11 min-w-11 px-3 rounded-xl border cursor-pointer text-xs font-bold active:scale-95';
const ON = 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]';
const OFF = 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white text-[var(--text-muted)]';

/** Anchors that come after `from` in today's day order and accept "before". */
export const laterPeriods = (periods: MagnetPeriodOption[], from: HabitMagnetPeriod): MagnetPeriodOption[] => {
  const at = periods.findIndex((p) => p.period === from);
  return at < 0 ? [] : periods.slice(at + 1).filter((p) => anchorSides(p.period).includes('before'));
};

export interface MagnetRangePickerProps {
  magnet: HabitMagnet;
  periods: MagnetPeriodOption[];
  slot: HabitMagnetSlot | undefined;
  onChange: (magnet: HabitMagnet) => void;
}

/** "ينتهي عند": ends the linked habit at the start of a later anchor; its length is then today's gap, read-only. */
export const MagnetRangePicker: React.FC<MagnetRangePickerProps> = ({ magnet, periods, slot, onChange }) => {
  const options = laterPeriods(periods, magnet.period);
  if (magnet.edge !== 'after' || options.length === 0) return null;
  const set = (until?: HabitMagnetPeriod) => {
    const { untilPeriod: _p, untilOffsetMin: _o, ...rest } = magnet;
    onChange(until ? { ...rest, untilPeriod: until } : rest);
    haptic('click');
  };
  const length = magnet.untilPeriod && slot && !slot.blocked ? slot.endMin - slot.startMin : null;
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto px-3 py-0.5" dir="rtl" role="group" aria-label="ينتهي عند">
      <span className="shrink-0 text-[11px] text-[var(--text-muted)]">ينتهي عند</span>
      <button type="button" aria-pressed={!magnet.untilPeriod} onClick={() => set()} className={`${CHIP} ${magnet.untilPeriod ? OFF : ON}`}>بدون</button>
      {options.map((p) => (
        <button key={p.period} type="button" aria-pressed={magnet.untilPeriod === p.period} onClick={() => set(p.period)}
          className={`${CHIP} ${magnet.untilPeriod === p.period ? ON : OFF}`}>{p.labelAr}</button>
      ))}
      {length !== null && <span className="shrink-0 text-[11px] text-[var(--text-muted)]">المدة {length} د</span>}
    </div>
  );
};
