/** Global floating mobile sheet tokens (8px side/bottom inset, 28px corner radius, single safe-area owner). */
export const sheetBackdrop =
  'fixed inset-0 z-50 flex items-end justify-center bg-black/80 px-2 pt-[max(16px,env(safe-area-inset-top))] pb-[calc(8px+env(safe-area-inset-bottom))] sm:items-center sm:p-4';

export const dashSheetBackdrop = `${sheetBackdrop} text-sm md:text-base`;

const glassBase = 'border-white/10 bg-black [html:not(.theme-sun)_&]:bg-none [html.theme-sun_&]:border-[var(--sun-hairline)] [html.theme-sun_&]:bg-white';

export const glassSurface = `glass-card ${glassBase}`;
export const floatingGlassSurface = `glass-elevated ${glassBase} [html:not(.theme-sun)_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_60px_-24px_rgba(0,0,0,0.95)]`;

export const sheetPanel =
  `flex w-full max-w-md max-h-full min-h-0 flex-col overflow-hidden rounded-[28px] border text-[var(--text-primary)] sm:max-h-[88dvh] sm:rounded-2xl ${glassSurface}`;

export const sheetHandle =
  'mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-[var(--text-muted)]/40 sm:hidden';

export const sheetFooter =
  'flex shrink-0 items-center gap-2 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white px-4 py-3';

/** 8px backdrop inset + 16px body padding + 4px rail margin = 28px exact mobile edge guard. */
export const sheetRail = 'mx-1 sm:mx-0';
