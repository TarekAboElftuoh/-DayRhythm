import { sheetRail } from '../ui/sheetTokens';

export const eventSheetBorder = 'border-hairline';
export const eventSheetSurface = 'bg-well';
const inheritedColors = '[--border-subtle:var(--dr-hairline)] [--border-active:rgb(255_255_255_/_0.2)] [--bg-card-elevated:var(--dr-well)] sun:[--border-active:var(--dr-hairline-strong)] sun:[--bg-card-elevated:var(--dr-modal-surface)]';

/** Shared visual and layout class tokens for unified event sheets. */
export const panel =
  `glass-card flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border bg-none text-ink sm:max-h-[88dvh] sm:rounded-2xl ${eventSheetBorder} bg-[var(--dr-modal-surface)] ${inheritedColors}`;

export const header =
  `shrink-0 border-b px-4 pt-2 pb-3 sm:pt-4 ${eventSheetBorder}`;

const secondaryButton = '[&_.glass-btn:not([class*=glass-btn--])]:bg-none [&_.glass-btn:not([class*=glass-btn--])]:bg-transparent [&_.glass-btn:not([class*=glass-btn--])]:border-[var(--border-subtle)] [&_.glass-btn:not([class*=glass-btn--])]:hover:text-ink';

export const body =
  `flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3 ${secondaryButton}`;

export const footer =
  `shrink-0 border-t px-4 py-3 ${eventSheetBorder} ${secondaryButton}`;

/** 28px mobile edge-gesture guard combined with backdrop inset and sheet body padding. */
export const rail = sheetRail;

export const field =
  `w-full min-h-11 rounded-xl border bg-transparent px-3 py-2 dr-phone-body text-sm text-ink placeholder:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-[var(--text-muted)] sun:border-[var(--dr-control-boundary)] ${eventSheetBorder}`;

export const chip =
  `dr-press dr-press--chip flex min-h-11 flex-1 items-center justify-center rounded-xl border px-2 dr-phone-meta text-xs font-medium text-[var(--text-muted)] cursor-pointer hover:text-ink ${eventSheetBorder} ${eventSheetSurface}`;

export const chipOn =
  'dr-press dr-press--chip flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 px-2 dr-phone-meta text-xs font-semibold text-[var(--dr-ink-on-wash)] cursor-pointer';

export const hint = 'dr-phone-meta text-xs text-[var(--text-muted)]';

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
