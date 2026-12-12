import { sheetRail } from '../ui/sheetTokens';

/** Shared visual and layout class tokens for unified event sheets. */
export const panel =
  'flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border border-[var(--border-locked)] aqua-sheet text-[var(--text-primary)] sm:max-h-[88dvh] sm:rounded-2xl';

export const header =
  'shrink-0 border-b border-[var(--border-locked)] px-4 pt-2 pb-3 sm:pt-4';

export const body =
  'flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3';

export const footer =
  'shrink-0 border-t border-[var(--border-locked)] bg-[var(--bg-canvas)] px-4 py-3';

/** 28px mobile edge-gesture guard combined with backdrop inset and sheet body padding. */
export const rail = sheetRail;

export const field =
  'w-full min-h-11 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--dr-aqua)] focus:outline-none';

export const chip =
  'flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-elevated)] px-2 text-xs font-medium text-[var(--text-muted)] cursor-pointer transition-colors hover:text-[var(--text-primary)]';

export const chipOn =
  'flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 px-2 text-xs font-semibold text-[var(--dr-aqua)] cursor-pointer transition-colors';

export const hint = 'text-xs text-[var(--text-muted)]';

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
