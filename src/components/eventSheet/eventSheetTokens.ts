import { sheetRail } from '../ui/sheetTokens';

export const eventSheetBorder = 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]';
export const eventSheetSurface = 'bg-black [html.theme-sun_&]:bg-[#ffffff]';
const inheritedColors = '[--border-subtle:rgb(255_255_255_/_0.1)] [--border-active:rgb(255_255_255_/_0.2)] [--bg-card-elevated:#000] [html.theme-sun_&]:[--border-subtle:var(--sun-hairline)] [html.theme-sun_&]:[--border-active:var(--sun-hairline-strong)] [html.theme-sun_&]:[--bg-card-elevated:#fff]';

/** Shared visual and layout class tokens for unified event sheets. */
export const panel =
  `glass-card flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border bg-none text-[var(--text-primary)] sm:max-h-[88dvh] sm:rounded-2xl ${eventSheetBorder} ${eventSheetSurface} ${inheritedColors}`;

export const header =
  `shrink-0 border-b px-4 pt-2 pb-3 sm:pt-4 ${eventSheetBorder}`;

const secondaryButton = '[&_.glass-btn:not([class*=glass-btn--])]:bg-none [&_.glass-btn:not([class*=glass-btn--])]:bg-transparent [&_.glass-btn:not([class*=glass-btn--])]:border-[var(--border-subtle)] [&_.glass-btn:not([class*=glass-btn--]):hover]:text-[var(--text-primary)]';

export const body =
  `flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3 ${secondaryButton}`;

export const footer =
  `shrink-0 border-t px-4 py-3 ${eventSheetBorder} ${secondaryButton}`;

/** 28px mobile edge-gesture guard combined with backdrop inset and sheet body padding. */
export const rail = sheetRail;

export const field =
  `w-full min-h-11 rounded-xl border bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--text-muted)] ${eventSheetBorder}`;

export const chip =
  `flex min-h-11 flex-1 items-center justify-center rounded-xl border px-2 text-xs font-medium text-[var(--text-muted)] cursor-pointer transition-colors hover:text-[var(--text-primary)] ${eventSheetBorder} ${eventSheetSurface}`;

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
