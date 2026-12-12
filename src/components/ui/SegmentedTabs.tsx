import type { ComponentType, KeyboardEvent, ReactNode } from 'react';
import { LayoutGroup, m } from 'framer-motion';
import { MotionMaxScope } from './MotionMaxScope';
import { SCRUB_BORDER, SCRUB_SPRING } from './scrub/tokens';

export interface SegmentedTabsProps {
  tabs: { id: string; label: string; Icon?: ComponentType<any>; badge?: ReactNode; ariaLabel?: string }[];
  value: string;
  onChange: (id: string) => void;
  layoutId: string;
  ariaLabel: string;
  compact?: boolean;
  className?: string;
}

export function SegmentPill({ layoutId }: { layoutId: string }) {
  return (
    <m.span
      aria-hidden="true"
      layoutId={layoutId}
      transition={SCRUB_SPRING}
      className="pointer-events-none absolute inset-0.5 rounded-full border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15"
    />
  );
}

export function SegmentedTabs({
  tabs, value, onChange, layoutId, ariaLabel, compact = false, className = '',
}: SegmentedTabsProps) {
  const selectedIndex = tabs.findIndex((tab) => tab.id === value);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]'));
    const index = buttons.findIndex((button) => button === event.target);
    if (index < 0) return;

    let next: number;
    switch (event.key) {
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = buttons.length - 1;
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
        const step = (event.key === 'ArrowRight') === rtl ? -1 : 1;
        next = (index + step + buttons.length) % buttons.length;
        break;
      }
      default:
        return;
    }
    event.preventDefault();
    buttons[next].focus();
    if (next !== selectedIndex) onChange(tabs[next].id);
  }

  return (
    <MotionMaxScope>
      <LayoutGroup id={layoutId}>
        <div role="tablist" aria-label={ariaLabel} onKeyDown={handleKeyDown}
          className={`flex rounded-full ${SCRUB_BORDER} ${className}`.trim()}>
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
                onClick={() => { if (!active) onChange(id); }}
                className={`relative isolate flex min-h-11 min-w-11 flex-1 cursor-pointer select-none items-center justify-center rounded-full font-medium transition-colors focus-visible:-outline-offset-2 ${compact ? 'px-2 text-xs' : 'px-4 text-sm'} ${active ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
              >
                {active && <SegmentPill layoutId="selection" />}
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
    </MotionMaxScope>
  );
}
