import { dashSheetBackdrop, sheetPanel, sheetRail } from '../../ui/sheetTokens';

const CHIP_BASE = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors';
const CHIP_OFF = 'border-[var(--border-locked)] text-[var(--text-muted)] hover:text-[var(--text-primary)]';
const CHIP_ON = 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]';

const SECTION = 'rounded-2xl border border-[var(--border-locked)] bg-black p-4 space-y-3';
const OVERLAP = 'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-start transition-colors';
export const taskSheetTokens = {
  backdrop: dashSheetBackdrop,
  panel: `${sheetPanel} aqua-sheet`,
  handle: 'mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-[var(--border-active)] sm:hidden',
  body: 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-3 space-y-3',
  rail: `${sheetRail} ${SECTION}`,
  footer: 'flex shrink-0 items-center gap-2 border-t border-[var(--border-locked)] px-5 py-3',
  field: 'min-h-11 w-full rounded-xl border border-[var(--border-locked)] bg-transparent px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--dr-aqua)] focus:outline-none',
  chip: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_OFF}`,
  chipOn: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_ON}`,
  pill: `${CHIP_BASE} w-full min-w-0 ${CHIP_OFF}`,
  pillOn: `${CHIP_BASE} w-full min-w-0 ${CHIP_ON}`,
  ghostPill: `${CHIP_BASE} min-w-0 ${CHIP_OFF}`,
  overlapOff: `${OVERLAP} ${CHIP_OFF}`,
  overlapOn: `${OVERLAP} ${CHIP_ON}`,
  subtaskRow: 'flex min-h-11 items-center border-b border-[var(--border-locked)]',
  tray: `${sheetRail} ${SECTION}`,
} as const;

export const sheetChip = (active: boolean): string => (active ? taskSheetTokens.chipOn : taskSheetTokens.chip);
export const sheetPill = (active: boolean): string => (active ? taskSheetTokens.pillOn : taskSheetTokens.pill);
