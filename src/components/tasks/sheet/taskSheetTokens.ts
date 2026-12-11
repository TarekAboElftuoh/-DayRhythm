/** Pure-OLED visual tokens for the unified Add/Edit Task Sheet. */
export const taskSheetTokens = {
  backdrop: 'fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 p-0 sm:p-4',
  panel: 'flex w-full flex-col overflow-hidden rounded-t-3xl border border-white/[0.07] bg-black sm:max-w-[480px] sm:rounded-2xl max-h-[88dvh]',
  handle: 'mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-white/20 sm:hidden',
  body: 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-3 space-y-3',
  rail: 'mx-3 sm:mx-0',
  footer: 'flex shrink-0 items-center gap-2 border-t border-white/[0.07] bg-black px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]',
  field: 'min-h-11 w-full rounded-xl border border-white/10 bg-black px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)]/50 focus:outline-none',
  chip: 'inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-black px-3 text-xs font-medium text-zinc-400 transition-[background-color,border-color,color] duration-150 hover:border-white/20 hover:text-zinc-200',
  chipOn: 'inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/12 px-3 text-xs font-medium text-[var(--dr-aqua)] transition-[background-color,border-color,color] duration-150',
  ghostPill: 'inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 bg-black px-3 text-xs font-medium text-zinc-400 transition-[background-color,border-color,color] duration-150 hover:border-white/25 hover:text-zinc-200',
  overlapOff: 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-white/15 bg-black px-3 py-1.5 text-start transition-[background-color,border-color,color] duration-150 hover:bg-white/5',
  overlapOn: 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/10 px-3 py-1.5 text-start transition-[background-color,border-color,color] duration-150',
  subtaskRow: 'flex min-h-11 items-center border-b border-white/[0.06] bg-black',
  tray: 'space-y-2.5 rounded-2xl border border-white/[0.07] bg-black p-3',
} as const;

export const sheetChip = (active: boolean): string =>
  active ? taskSheetTokens.chipOn : taskSheetTokens.chip;
