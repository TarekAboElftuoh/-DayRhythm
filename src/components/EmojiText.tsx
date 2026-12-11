import React from 'react';
import { FluentEmoji } from './FluentEmoji';

const INLINE_EMOJI_RE = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*)/gu;

export interface EmojiTextProps {
  text: string;
  size?: number;
  className?: string;
  emojiClassName?: string;
}

/** Splits text on inline emojis and renders each glyph via `<FluentEmoji>`. */
export const EmojiText: React.FC<EmojiTextProps> = ({
  text,
  size = 15,
  className,
  emojiClassName = 'align-[-2px]',
}) => {
  if (!text) return null;
  const parts = text.split(INLINE_EMOJI_RE);
  if (parts.length === 1) {
    return className ? <span className={className}>{text}</span> : <>{text}</>;
  }

  const nodes = parts.map((part, idx) => {
    if (!part) return null;
    if (idx % 2 === 1) {
      return <FluentEmoji key={`${idx}-${part}`} emoji={part} size={size} className={emojiClassName} />;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });

  return className ? <span className={className}>{nodes}</span> : <>{nodes}</>;
};
