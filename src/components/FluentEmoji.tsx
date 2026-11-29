import React from 'react';
import { resolveFluentEmoji } from '../utils/fluentEmojiResolver';

interface FluentEmojiProps {
  emoji: string;
  size?: number;
  className?: string;
}

export const FluentEmoji: React.FC<FluentEmojiProps> = ({
  emoji,
  size = 24,
  className = '',
}) => {
  // Pairs like "📅 🏃" arrive as one prop: render each glyph on one nowrap row
  // so they never wrap onto separate lines or overflow into neighbours.
  const tokens = emoji.trim().split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    return (
      <span className={`inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 ${className}`}>
        {tokens.map((token, i) => (
          <FluentEmoji key={`${i}-${token}`} emoji={token} size={size} />
        ))}
      </span>
    );
  }

  const { canonical, assetUrl } = resolveFluentEmoji(emoji);

  if (assetUrl) {
    return (
      <img
        src={assetUrl}
        alt={canonical}
        width={size}
        height={size}
        className={`pointer-events-none select-none object-contain inline-block shrink-0 ${className}`}
        draggable={false}
      />
    );
  }

  return (
    <span
      className={`pointer-events-none select-none inline-flex items-center justify-center shrink-0 leading-none ${className}`}
      style={{ fontSize: size, width: size, height: size }}
      role="img"
      aria-label={canonical}
    >
      {canonical || emoji}
    </span>
  );
};
