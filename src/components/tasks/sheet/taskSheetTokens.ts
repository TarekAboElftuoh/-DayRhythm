import { CHOICE_OFF, CHOICE_ON } from '../../ui/choiceStyles';
import { dashSheetBackdrop, sheetRail } from '../../ui/sheetTokens';

const HAIRLINE = 'border-hairline';
const SURFACE = 'bg-well';
// Shared controls inside the sheet also read the app's border and surface variables.
const INHERITED_COLORS = '[--border-locked:var(--dr-hairline)] [--border-subtle:var(--border-locked)] [--bg-card-elevated:var(--dr-well)] sun:[--bg-card-elevated:var(--dr-modal-surface)]';
const CHIP_BASE = 'dr-press inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 dr-phone-meta text-[13px]';
// The six options of the sheet: icons line up at the start of each column.
const PILL_BASE = 'dr-press inline-flex min-h-11 cursor-pointer items-center justify-start gap-2.5 rounded-xl border px-4 py-1.5 text-start text-[13px]';
const CHIP_OFF = CHOICE_OFF;
const CHIP_ON = CHOICE_ON;

const SECTION = `rounded-2xl border p-4 space-y-3 ${HAIRLINE} ${SURFACE}`;
const OVERLAP = 'dr-press flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-start';
export const taskSheetTokens = {
  backdrop: dashSheetBackdrop,
  panel: `glass-card flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border bg-none text-ink sm:max-h-[88dvh] sm:rounded-2xl ${HAIRLINE} bg-[var(--dr-modal-surface)] ${INHERITED_COLORS}`,
  handle: 'mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-[var(--text-muted)]/40 sm:hidden',
  body: 'flex-1 min-h-0 overflow-y-auto overflow-x-clip overscroll-contain scroll-py-4 px-5 sm:px-4 divide-y divide-hairline',
  rail: `${sheetRail} ${SECTION}`,
  footer: `flex shrink-0 flex-wrap items-center gap-2 border-t px-5 py-2 sm:py-3 ${HAIRLINE}`,
  field: `min-h-11 w-full rounded-xl border bg-transparent px-3 dr-phone-body text-sm text-ink placeholder:text-[var(--text-muted)] focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-[var(--dr-aqua)] sun:border-[var(--dr-control-boundary)] ${HAIRLINE}`,
  chip: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_OFF}`,
  chipOn: `${CHIP_BASE} min-w-11 shrink-0 ${CHIP_ON}`,
  pill: `${PILL_BASE} w-full min-w-0 ${CHIP_OFF}`,
  pillOn: `${PILL_BASE} w-full min-w-0 ${CHIP_ON}`,
  ghostPill: `${PILL_BASE} w-full min-w-0 ${CHIP_OFF}`,
  overlapOff: `${OVERLAP} ${CHIP_OFF}`,
  overlapOn: `${OVERLAP} ${CHIP_ON}`,
  subtaskRow: `flex min-h-11 items-center border-b ${HAIRLINE}`,
  tray: `${sheetRail} ${SECTION}`,
} as const;

export const sheetChip = (active: boolean): string => (active ? taskSheetTokens.chipOn : taskSheetTokens.chip);
export const sheetPill = (active: boolean): string => (active ? taskSheetTokens.pillOn : taskSheetTokens.pill);
