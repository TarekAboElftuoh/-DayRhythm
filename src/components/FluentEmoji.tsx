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
