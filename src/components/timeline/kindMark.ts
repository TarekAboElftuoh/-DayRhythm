import type { CSSProperties } from 'react';
import { Calendar, Check, Repeat, type LucideIcon } from 'lucide-react';
import type { DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';

export interface KindMark {
  Icon: LucideIcon;
  labelAr: string;
  /** Classes / style of the 3px side bar: same accent, told apart by shape. */
  barClass: string;
  barStyle?: CSSProperties;
}

export const KIND_MARKS: Record<DayTimelinePlacedItem['kind'], KindMark> = {
  event: { Icon: Calendar, labelAr: 'موعد', barClass: 'bg-[#7FFFD4]' },
  habit: {
    Icon: Repeat,
    labelAr: 'عادة',
    barClass: '',
    barStyle: { backgroundImage: 'repeating-linear-gradient(to bottom, #7FFFD4 0 4px, transparent 4px 7px)' },
  },
  task: { Icon: Check, labelAr: 'مهمة', barClass: 'border border-[#7FFFD4]' },
};
