import React from 'react';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { anchorSides } from '../../../engines/rhythm/anchorMatrix';
import { haptic } from '../../../services/hapticBridge';
import { magnetPeriodLabelAr, type HabitMagnetSlot } from '../../../engines/rhythm/habitMagnet';
import { GlassSelect } from '../../ui/GlassSelect';
import type { MagnetPeriodOption } from './useHabitMagnets';

type EndChoice = HabitMagnetPeriod | 'none';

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
  const choices: { id: EndChoice; label: string }[] = [
    { id: 'none', label: 'بدون' },
    ...options.map((p) => ({ id: p.period, label: p.labelAr })),
  ];
  // A saved end that is not offered today (sun session switched off, start moved past it) still shows its name.
  const until = magnet.untilPeriod;
  if (until && !options.some((p) => p.period === until)) {
    choices.push({ id: until, label: periods.find((p) => p.period === until)?.labelAr ?? magnetPeriodLabelAr(until) });
  }
  return (
    <div className="flex items-center gap-3" dir="rtl" role="group" aria-label="ينتهي عند">
      <span className="min-w-0 flex-1 dr-phone-meta text-xs font-medium text-ink">ينتهي عند</span>
      {length !== null && <span className="shrink-0 dr-phone-meta text-xs text-[var(--text-muted)]">المدة <bdi dir="ltr">{length}</bdi> د</span>}
      <GlassSelect<EndChoice>
        label="ينتهي عند"
        value={until ?? 'none'}
        options={choices}
        onChange={(id) => set(id === 'none' ? undefined : id)}
        className="w-40 shrink-0 focus-visible:-outline-offset-2 md:w-80"
        // Six rows fit the popover before it scrolls.
        desktopTwoColumns={choices.length > 6}
      />
    </div>
  );
};
