/** Global floating mobile sheet tokens (8px side/bottom inset, 28px corner radius, single safe-area owner). */
export const sheetBackdrop =
  'dr-sheet-backdrop fixed inset-x-0 top-[var(--dr-ime-top,0px)] bottom-[var(--dr-ime-bottom,0px)] z-50 flex items-end justify-center overscroll-contain bg-[var(--backdrop-scrim)] px-2 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] sm:items-center sm:px-4 sm:pb-[calc(16px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] md:pb-[calc(20px+env(safe-area-inset-bottom)+var(--dr-alert-h,0px))]';

export const dashSheetBackdrop = `${sheetBackdrop} dr-phone-body text-sm md:text-base`;

export const flatSurface = 'border-hairline bg-[var(--bg-surface)]';
/** AMOLED: nested surfaces stay flat black wells; a top-level one follows the .glass-card tone and keeps its lit top line. */
export const glassSurface = `glass-card ${flatSurface} [html:not(.theme-sun)_.glass-card_&]:bg-none [html:not(.theme-sun)_&:not(.glass-card_*)]:bg-[var(--glass-base)]`;
export const floatingGlassSurface = `glass-elevated border-hairline bg-[var(--dr-floating-surface)] [html:not(.theme-sun)_&]:bg-none [html:not(.theme-sun)_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_60px_-24px_rgba(0,0,0,0.95)]`;

export const sheetPanel =
  'flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border border-hairline bg-[var(--dr-modal-surface)] text-ink sm:max-h-[min(100%,88dvh)] sm:rounded-2xl';

export const sheetHandle =
  'mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-[var(--text-muted)]/40 sm:hidden';

export const sheetTitle = 'dr-phone-title dr-sheet-title text-xl font-bold text-ink';

export const sheetFooter =
  'flex shrink-0 items-center gap-2 border-t border-[var(--dr-modal-footer-border)] bg-[var(--dr-modal-footer-surface)] px-4 py-3';

/** 8px backdrop inset + 16px body padding + 4px rail margin = 28px exact mobile edge guard. */
export const sheetRail = 'mx-1 sm:mx-0';
