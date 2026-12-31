import type { ComponentType, KeyboardEvent, ReactNode } from 'react';
import { LayoutGroup, m } from 'framer-motion';
import { SCRUB_BORDER, SCRUB_SPRING } from './scrub/tokens';
import { nextRovingIndex } from './rovingIndex';
import { haptic } from '../../services/hapticBridge';

export interface SegmentedTabsProps {
  tabs: { id: string; label: string; Icon?: ComponentType; badge?: ReactNode; ariaLabel?: string }[];
  value: string;
  onChange: (id: string) => void;
  layoutId: string;
  ariaLabel: string;
  compact?: boolean;
  className?: string;
}

/** The one "selected" thumb. Full-pill scrub tracks keep the default radius; rounded-xl switchers pass 10px. */
export function SegmentPill({ layoutId, layoutDependency, className = 'rounded-full' }: {
  layoutId: string; layoutDependency?: string; className?: string;
}) {
  return (
    <m.span
      aria-hidden="true"
      layoutId={layoutId}
      layoutDependency={layoutDependency}
      transition={SCRUB_SPRING}
      className={`dr-rim pointer-events-none absolute inset-0.5 border border-[var(--dr-control-rim)] bg-[var(--dr-aqua)]/12 ${className}`}
    />
  );
}

/** A tab label that turns bold when chosen without moving its neighbours: the bold width is always reserved. */
export function SteadyLabel({ children, active }: { children: string; active: boolean }) {
  return (
    <span className="relative z-10 grid justify-items-center after:invisible after:h-0 after:overflow-hidden after:font-bold after:content-[attr(data-label)]" data-label={children}>
      <span className={active ? 'font-bold' : 'font-medium'}>{children}</span>
    </span>
  );
}

export function SegmentedTabs({
  tabs, value, onChange, layoutId, ariaLabel, compact = false, className = '',
}: SegmentedTabsProps) {
  const selectedIndex = tabs.findIndex((tab) => tab.id === value);

  function select(id: string) {
    haptic('tick');
    onChange(id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]'));
    const index = buttons.findIndex((button) => button === event.target);
    if (index < 0) return;

    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    const next = nextRovingIndex(event.key, index, buttons.length, rtl);
    if (next === null) return;
    event.preventDefault();
    buttons[next].focus();
    if (next !== selectedIndex) select(tabs[next].id);
  }

  return (
    <LayoutGroup id={layoutId}>
      <div role="tablist" aria-label={ariaLabel} onKeyDown={handleKeyDown}
        className={`flex rounded-xl ${SCRUB_BORDER} ${className}`.trim()}>
        {tabs.map(({ id, label, Icon, badge, ariaLabel: tabLabel }, index) => {
          const active = index === selectedIndex;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-label={tabLabel}
              aria-selected={active}
              tabIndex={index === Math.max(0, selectedIndex) ? 0 : -1}
              onClick={() => { if (!active) select(id); }}
              className={`dr-press relative isolate flex min-h-11 min-w-11 flex-1 cursor-pointer select-none items-center justify-center rounded-xl focus-visible:-outline-offset-2 ${compact ? 'px-2 text-xs' : 'px-4 text-sm'} max-sm:text-[13px] max-sm:leading-[20px] ${active ? 'font-bold text-[var(--dr-ink-on-wash)]' : 'font-medium text-[var(--text-muted)] hover:text-ink'}`}
            >
              {active && <SegmentPill layoutId="selection" className="rounded-[10px]" />}
              <span className="relative inline-flex items-center gap-1 whitespace-nowrap">
                {Icon && <span aria-hidden="true" className="inline-flex [&>svg]:size-4"><Icon /></span>}
                <span data-segment-label={active ? '' : undefined}>{label}</span>
                {badge}
              </span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
