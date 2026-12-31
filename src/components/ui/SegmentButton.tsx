import type { ButtonHTMLAttributes } from 'react';
import { SegmentPill } from './SegmentedTabs';

/** The cut-in track behind a row of `SegmentButton`s. */
export const SEGMENT_TRACK = 'flex rounded-xl border border-hairline bg-well';

/** One choice in a segmented row that is not a tab list; the caller owns the ARIA state. */
export function SegmentButton({ active, layoutId, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  active: boolean;
  layoutId: string;
}) {
  return (
    <button
      type="button"
      className={`dr-press relative isolate flex min-h-11 min-w-0 flex-1 basis-0 cursor-pointer items-center justify-center rounded-xl px-1 text-[13px] leading-5 transition-colors duration-200 focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45 ${
        active ? 'font-bold text-[var(--dr-ink-on-wash)]' : 'font-medium text-[var(--text-muted)] hover:text-ink'
      } ${className}`.trim()}
      {...rest}
    >
      {active && <SegmentPill layoutId={layoutId} layoutDependency={layoutId} className="rounded-[10px]" />}
      <span className="relative inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap">{children}</span>
    </button>
  );
}
