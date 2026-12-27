import React from 'react';

/** Quiet studio signature at the end of Settings. The mark follows the text color in both themes. */
export const BrandSignatureFooter: React.FC = () => (
  <footer className="flex shrink-0 justify-center">
    <a
      href="https://ta13.online"
      target="_blank"
      rel="noopener noreferrer"
      className="dr-phone-meta inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-xs text-[var(--text-muted)] transition-colors duration-200 ease-out hover:text-ink motion-reduce:transition-none"
    >
      <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" className="shrink-0 opacity-60" aria-hidden="true">
        <path fillOpacity="0.45" d="M1 1h3v14H1zM12 1h3v14h-3z" />
        <path d="M1 1h14l-3 3h-2v11H6V4H4z" />
      </svg>
      <span dir="ltr">Tarek AboElftouh</span>
    </a>
  </footer>
);
