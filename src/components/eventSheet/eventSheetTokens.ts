import { CHOICE_OFF, CHOICE_ON } from '../ui/choiceStyles';
import { sheetRail } from '../ui/sheetTokens';

export const eventSheetBorder = 'border-hairline';
export const eventSheetSurface = 'bg-well';
const inheritedColors = '[--border-subtle:var(--dr-hairline)] [--border-active:rgb(255_255_255_/_0.2)] [--bg-card-elevated:var(--dr-well)] sun:[--border-active:var(--dr-hairline-strong)] sun:[--bg-card-elevated:var(--dr-modal-surface)]';

/** Shared visual and layout class tokens for unified event sheets. */
export const panel =
  `glass-card flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border bg-none text-ink sm:max-h-[88dvh] sm:rounded-2xl ${eventSheetBorder} bg-[var(--dr-modal-surface)] ${inheritedColors}`;

export const header =
  `shrink-0 border-b px-4 pt-2 pb-3 sm:pt-4 ${eventSheetBorder}`;

export const body =
  'flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3 space-y-3';

export const footer =
  `shrink-0 border-t px-4 py-3 ${eventSheetBorder}`;

/** 28px mobile edge-gesture guard combined with backdrop inset and sheet body padding. */
export const rail = sheetRail;

export const field =
  `w-full min-h-11 rounded-xl border bg-transparent px-3 py-2 dr-phone-body text-sm text-ink placeholder:text-[var(--text-muted)] focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-[var(--dr-aqua)] sun:border-[var(--dr-control-boundary)] ${eventSheetBorder}`;

export const chip =
  `dr-press flex min-h-11 flex-1 items-center justify-center rounded-xl px-2 text-[13px] cursor-pointer ${CHOICE_OFF}`;

export const chipOn =
  `dr-press flex min-h-11 flex-1 items-center justify-center rounded-xl border px-2 text-[13px] cursor-pointer ${CHOICE_ON}`;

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
