import { dashSheetBackdrop, sheetFooter, sheetHandle, sheetPanel, sheetRail } from '../../ui/sheetTokens';

const CHIP_BASE = 'inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-[background-color,border-color,color] duration-150';
const CHIP_OFF = 'border-white/10 bg-black text-zinc-400 hover:border-white/20 hover:text-zinc-200';
const CHIP_ON = 'border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/12 text-[var(--dr-aqua)]';

/** Pure-OLED visual tokens for the unified Add/Edit Task Sheet. */
export const taskSheetTokens = {
  backdrop: dashSheetBackdrop,
  panel: sheetPanel,
  handle: sheetHandle,
  body: 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-3 space-y-3',
  rail: sheetRail,
  footer: sheetFooter,
  field: 'min-h-11 w-full rounded-xl border border-white/10 bg-black px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)]/50 focus:outline-none',
  chip: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_OFF}`,
  chipOn: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_ON}`,
  pill: `${CHIP_BASE} w-full min-w-0 ${CHIP_OFF}`,
  pillOn: `${CHIP_BASE} w-full min-w-0 ${CHIP_ON}`,
  ghostPill: 'inline-flex min-h-12 w-full min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 bg-black px-3 text-sm font-medium text-zinc-400 transition-[background-color,border-color,color] duration-150 hover:border-white/25 hover:text-zinc-200',
  overlapOff: 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-white/15 bg-black px-3 py-1.5 text-start transition-[background-color,border-color,color] duration-150 hover:bg-white/5',
  overlapOn: 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/10 px-3 py-1.5 text-start transition-[background-color,border-color,color] duration-150',
  subtaskRow: 'flex min-h-11 items-center border-b border-white/[0.06] bg-black',
  tray: 'space-y-2.5 rounded-2xl border border-white/[0.07] bg-black p-3',
} as const;

export const sheetChip = (active: boolean): string => (active ? taskSheetTokens.chipOn : taskSheetTokens.chip);
export const sheetPill = (active: boolean): string => (active ? taskSheetTokens.pillOn : taskSheetTokens.pill);
