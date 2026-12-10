import { createElement, type CSSProperties } from 'react';
import { Calendar, Check, Repeat, type LucideIcon } from 'lucide-react';
import type { DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';

type Kind = DayTimelinePlacedItem['kind'];

export interface KindMark {
  Icon: LucideIcon;
  labelAr: string;
  /** Classes / style of the 3px side bar: same accent, told apart by shape. */
  barClass: string;
  barStyle?: CSSProperties;
}

export const KIND_MARKS: Record<Kind, KindMark> = {
  event: { Icon: Calendar, labelAr: 'موعد', barClass: 'bg-[#7FFFD4]' },
  habit: {
    Icon: Repeat,
    labelAr: 'عادة',
    barClass: '',
    barStyle: { backgroundImage: 'repeating-linear-gradient(to bottom, #7FFFD4 0 4px, transparent 4px 7px)' },
  },
  task: { Icon: Check, labelAr: 'مهمة', barClass: 'border border-[#7FFFD4]' },
};

export interface KindSurface {
  bgClass: string;
  borderClass: string;
  /** Start bar on the grid card; tasks have none, their checkbox glyph marks them. */
  bar?: { className: string; style?: CSSProperties };
}

// The bars paint with the text colour, so the sun theme darkens them with the accent text.
export const KIND_SURFACE: Record<Kind, KindSurface> = {
  event: {
    bgClass: 'bg-[var(--dr-kind-event-bg)]',
    borderClass: 'border-[#7FFFD4]/30',
    bar: { className: 'text-[#7FFFD4] bg-current' },
  },
  habit: {
    bgClass: 'bg-[var(--dr-kind-habit-bg)]',
    borderClass: 'border-white/10',
    bar: { className: 'text-[#7FFFD4]', style: { backgroundImage: 'repeating-linear-gradient(to bottom, currentColor 0 4px, transparent 4px 7px)' } },
  },
  task: { bgClass: 'bg-[var(--dr-kind-task-bg)]', borderClass: 'border-[var(--dr-kind-task-border)]' },
};

/** The kind mark of a grid card: a checkbox for tasks, an icon for habits and events. */
export function KindGlyph({ kind, completed }: { kind: Kind; completed?: boolean }) {
  const { Icon, labelAr } = KIND_MARKS[kind];
  if (kind !== 'task') {
    return createElement(Icon, { role: 'img', 'aria-label': labelAr, strokeWidth: 1.75, className: 'h-3 w-3 shrink-0 text-zinc-400' });
  }
  return createElement(
    'span',
    {
      role: 'img',
      'aria-label': labelAr,
      'data-kind-glyph': completed ? 'done' : 'task',
      className: `flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-[3px] border border-[#7FFFD4]/70 ${completed ? 'bg-[#7FFFD4]' : ''}`,
    },
    completed ? createElement(Check, { 'aria-hidden': true, strokeWidth: 3.5, className: 'h-2 w-2 text-black' }) : null
  );
}
