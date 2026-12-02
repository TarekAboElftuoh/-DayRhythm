import React from 'react';

/** Hex (#RRGGBB) + alpha 0..1 → #RRGGBBAA. Falls back to the input when it is not a 6-digit hex. */
function withAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  return `${hex}${Math.round(alpha * 255).toString(16).padStart(2, '0')}`;
}

/** Crisp 135° two-triangle split (hard stop at 50%): habit color on one triangle, sun color on the other. */
export function fusedDiagonalGradient(primaryHex: string, secondaryHex: string, alpha = 0.62): string {
  const a = withAlpha(primaryHex, alpha);
  const b = withAlpha(secondaryHex, alpha);
  return `linear-gradient(135deg, ${a} 0%, ${a} 50%, ${b} 50%, ${b} 100%)`;
}

/**
 * Absolute-fill backdrop for a fused alert card: diagonal two-triangle tint + a dark AMOLED scrim,
 * so Arabic RTL text layered above stays sharp. Render as the first child of a `relative overflow-hidden` card.
 */
export const FusedCardBackdrop: React.FC<{ primaryHex: string; secondaryHex: string }> = ({ primaryHex, secondaryHex }) => (
  <>
    <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ background: fusedDiagonalGradient(primaryHex, secondaryHex) }} />
    <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[#05070B]/80" />
  </>
);

/** The paired emojis: habit emoji + sun emoji, each on its own triangle color. */
export const FusedEmojiPair: React.FC<{
  habitEmoji: React.ReactNode;
  sunEmoji: React.ReactNode;
  primaryHex: string;
  secondaryHex: string;
  size?: 'sm' | 'lg';
}> = ({ habitEmoji, sunEmoji, primaryHex, secondaryHex, size = 'sm' }) => {
  const box = size === 'lg' ? 'h-24 w-24 text-5xl' : 'h-11 w-11 text-xl';
  return (
    <div className="flex shrink-0 items-center" dir="ltr">
      <span
        className={`flex items-center justify-center rounded-full border bg-black/70 ${box}`}
        style={{ borderColor: withAlpha(primaryHex, 0.8) }}
      >
        {habitEmoji}
      </span>
      <span
        className={`-ms-3 flex items-center justify-center rounded-full border bg-black/70 ${box}`}
        style={{ borderColor: withAlpha(secondaryHex, 0.8) }}
      >
        {sunEmoji}
      </span>
    </div>
  );
};
