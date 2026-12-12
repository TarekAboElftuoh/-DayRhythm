import { dashSheetBackdrop, sheetPanel, sheetRail } from '../../ui/sheetTokens';

const CHIP_BASE = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-[background-color,border-color,color] duration-150';
const CHIP_OFF = 'border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] text-[var(--text-muted)] hover:border-[var(--border-active)] hover:text-[var(--text-primary)]';
const CHIP_ON = 'border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)]';

/** Aquamarine + AMOLED glass tokens for the unified Add/Edit Task Sheet. */
export const taskSheetTokens = {
  backdrop: dashSheetBackdrop,
  panel: `${sheetPanel} aqua-sheet`,
  handle: 'mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-[var(--border-active)] sm:hidden',
  body: 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-3 space-y-3',
  rail: sheetRail,
  footer: 'flex shrink-0 items-center gap-2 border-t border-[var(--border-locked)] bg-[var(--bg-canvas)] px-4 py-3',
  field: 'min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--dr-aqua)]/50 focus:outline-none',
  chip: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_OFF}`,
  chipOn: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_ON}`,
  pill: `${CHIP_BASE} w-full min-w-0 ${CHIP_OFF}`,
  pillOn: `${CHIP_BASE} w-full min-w-0 ${CHIP_ON}`,
  ghostPill: 'inline-flex min-h-12 w-full min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 text-sm font-medium text-[var(--text-muted)] transition-[background-color,border-color,color] duration-150 hover:border-[var(--border-active)] hover:text-[var(--text-primary)]',
  overlapOff: 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 py-1.5 text-start transition-[background-color,border-color,color] duration-150 hover:bg-[var(--accent-primary)]/10',
  overlapOn: 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/10 px-3 py-1.5 text-start transition-[background-color,border-color,color] duration-150',
  subtaskRow: 'flex min-h-11 items-center border-b border-[var(--border-locked)] bg-[var(--bg-card-elevated)]',
  tray: 'space-y-2.5 rounded-2xl border border-[var(--border-locked)] bg-[var(--bg-card-elevated)] p-3',
} as const;

export const sheetChip = (active: boolean): string => (active ? taskSheetTokens.chipOn : taskSheetTokens.chip);
export const sheetPill = (active: boolean): string => (active ? taskSheetTokens.pillOn : taskSheetTokens.pill);
