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
  event: { Icon: Calendar, labelAr: 'موعد', barClass: 'bg-[var(--dr-aqua)]' },
  habit: {
    Icon: Repeat,
    labelAr: 'عادة',
    barClass: '',
    barStyle: { backgroundImage: 'repeating-linear-gradient(to bottom, var(--dr-aqua) 0 4px, transparent 4px 7px)' },
  },
  task: { Icon: Check, labelAr: 'مهمة', barClass: 'border border-[var(--dr-aqua)]' },
};

/** Engines fill ☑️ in for a task without an emoji. Drawn beside a title it reads as "done", so cards skip it. */
export const ownEmoji = (emoji?: string): string | undefined => (emoji && emoji !== '☑️' ? emoji : undefined);

export interface KindSurface {
  bgClass: string;
  borderClass: string;
  /** Start bar on the grid card; tasks have none, their checkbox glyph marks them. */
  bar?: { className: string; style?: CSSProperties };
}

// The bars paint with the text colour, so the sun theme darkens them with the accent text.
// Sun aliases the two aqua tokens, so habits are told apart there by intensity.
export const KIND_SURFACE: Record<Kind, KindSurface> = {
  event: {
    bgClass: 'bg-[color-mix(in_srgb,var(--dr-aqua)_14%,var(--dr-well))]',
    borderClass: 'border-[var(--dr-aqua)]/40',
    bar: { className: 'text-[var(--dr-aqua)] bg-current' },
  },
  habit: {
    bgClass: 'bg-[color-mix(in_srgb,var(--dr-aqua-secondary)_10%,var(--dr-well))] sun:bg-[color-mix(in_srgb,var(--dr-aqua)_6%,var(--dr-well))]',
    borderClass: 'border-[var(--dr-aqua-secondary)]/30',
    bar: { className: 'text-[var(--dr-aqua)]', style: { backgroundImage: 'repeating-linear-gradient(to bottom, currentColor 0 4px, transparent 4px 7px)' } },
  },
  task: {
    bgClass: 'bg-[color-mix(in_srgb,var(--text-primary)_7%,var(--dr-well))]',
    borderClass: 'border-ink/20',
  },
};

/** The kind mark of a grid card: a checkbox for tasks, an icon for habits and events. */
export function KindGlyph({ kind, completed }: { kind: Kind; completed?: boolean }) {
  const { Icon, labelAr } = KIND_MARKS[kind];
  if (kind !== 'task') {
    return createElement(Icon, { role: 'img', 'aria-label': labelAr, strokeWidth: 1.75, className: 'h-3 w-3 shrink-0 text-[var(--text-muted)]' });
  }
  return createElement(
    'span',
    {
      role: 'img',
      'aria-label': labelAr,
      'data-kind-glyph': completed ? 'done' : 'task',
      className: `flex h-2.5 w-2.5 shrink-0 items-center justify-center rounded-[3px] border border-[var(--dr-aqua)]/70 ${completed ? 'bg-[var(--dr-aqua)]' : ''}`,
    },
    completed ? createElement(Check, { 'aria-hidden': true, strokeWidth: 3.5, className: 'h-2 w-2 text-on-accent' }) : null
  );
}
