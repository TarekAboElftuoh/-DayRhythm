import type { ReactNode } from 'react';

/**
 * One-line title that always keeps its beginning. Truncation and `dir="auto"` sit on the same element, so an
 * English title in this RTL app is cut at its end, not at its start. `w-fit` keeps it on the reading side.
 */
export function TruncatedTitle({ className = '', children }: { className?: string; children: ReactNode }) {
  return <bdi dir="auto" className={`block w-fit min-w-0 max-w-full truncate ${className}`.trim()}>{children}</bdi>;
}
