/** Shared visual and layout class tokens for unified event sheets. */
export const panel =
  'flex w-full max-w-md max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-white/15 bg-black text-white';

export const header =
  'shrink-0 border-b border-white/15 px-4 pt-2 pb-3 sm:pt-4';

export const body =
  'flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3';

export const footer =
  'shrink-0 border-t border-white/15 bg-black px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]';

/** 28px mobile edge-gesture guard combined with the sheet body's 16px horizontal padding. */
export const rail = 'mx-3 sm:mx-0';

export const field =
  'w-full min-h-11 rounded-xl border border-white/15 bg-[#18181B] px-3 py-2 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-[var(--dr-aqua)] focus:outline-none';

export const chip =
  'flex min-h-11 flex-1 items-center justify-center rounded-xl border border-white/15 bg-[#18181B] px-2 text-xs font-medium text-zinc-300 cursor-pointer transition-colors hover:text-white';

export const chipOn =
  'flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 px-2 text-xs font-semibold text-[var(--dr-aqua)] cursor-pointer transition-colors';

export const hint = 'text-xs text-zinc-400';

export const eventSheetTokens = {
  panel,
  header,
  body,
  footer,
  rail,
  field,
  chip,
  chipOn,
  hint,
} as const;
