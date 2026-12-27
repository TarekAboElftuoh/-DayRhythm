import React from 'react';

export interface TextSegment { text: string; href?: string }

const URL_RE = /(https?:\/\/[^\s<>"']+)/gi;
const TRAILING = /[.,;:!?\]}»،؛؟]$/;

const isWebUrl = (candidate: string): boolean => {
  try {
    const { protocol } = new URL(candidate);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

/** Plain text and `http(s)` links only; every other scheme stays text. */
export function splitLinks(text: string): TextSegment[] {
  const out: TextSegment[] = [];
  // The capture group puts every match at an odd index.
  text.split(URL_RE).forEach((part, i) => {
    let url = part;
    // Sentence punctuation is not part of the link; a ")" is, when the URL opened one.
    while (i % 2 && (TRAILING.test(url) || (url.endsWith(')') && !url.includes('(')))) url = url.slice(0, -1);
    if (i % 2 && isWebUrl(url)) {
      out.push({ text: url, href: url });
      if (url.length < part.length) out.push({ text: part.slice(url.length) });
    } else if (part) out.push({ text: part });
  });
  return out;
}

export const LinkifiedText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {splitLinks(text).map((s, i) => (s.href
      ? <a key={i} href={s.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="break-all text-[var(--dr-aqua)] underline"><bdi dir="ltr">{s.text}</bdi></a>
      : <React.Fragment key={i}>{s.text}</React.Fragment>))}
  </>
);
