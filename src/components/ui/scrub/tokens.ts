/** Shared AMOLED scrub design tokens (Tasks look). */
export const SCRUB_SURFACE = '#000000';
export const SCRUB_BORDER = 'border border-white/[0.07]';
export const SCRUB_AQUA = 'var(--dr-aqua)';
export const SCRUB_SPRING = { type: 'spring', stiffness: 500, damping: 38 } as const;
export const SCRUB_TRACK_CLS = `touch-none select-none ${SCRUB_BORDER} bg-black`;
