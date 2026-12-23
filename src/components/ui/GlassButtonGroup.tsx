import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { nextRovingIndex } from './rovingIndex';

export interface GlassButtonGroupProps {
  /** Accessible name of the toolbar. */
  label: string;
  className?: string;
  children: ReactNode;
}

/** Portaled popovers are not DOM descendants, so their buttons never join the row. */
const rowButtons = (root: HTMLElement): HTMLButtonElement[] => {
  const reading = getComputedStyle(root).direction === 'rtl' ? -1 : 1;
  // Visual order, since CSS `order` can move a button away from its DOM position.
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button:not([disabled])'))
    .filter((button) => button.getClientRects().length > 0)
    .sort((a, b) => (a.getBoundingClientRect().left - b.getBoundingClientRect().left) * reading);
};

/** One tab stop for a row of buttons; arrows follow the computed reading direction. */
export function GlassButtonGroup({ label, className = '', children }: GlassButtonGroupProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLButtonElement | null>(null);

  const setTabStop = (buttons: HTMLButtonElement[], next: HTMLButtonElement | undefined) => {
    currentRef.current = next ?? null;
    for (const button of buttons) button.tabIndex = button === next ? 0 : -1;
  };

  const sync = () => {
    const root = rootRef.current;
    if (!root) return;
    const buttons = rowButtons(root);
    const current = buttons.find((button) => button === currentRef.current);
    setTabStop(buttons, current ?? buttons[0]);
  };

  useLayoutEffect(sync, []);

  // Children that re-render or portal in on their own never re-run the effect above.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(root, { childList: true, subtree: true, attributeFilter: ['disabled'] });
    return () => observer.disconnect();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    const root = event.currentTarget;
    const buttons = rowButtons(root);
    const index = buttons.findIndex((button) => button === event.target);
    if (index < 0) return;
    const rtl = getComputedStyle(root).direction === 'rtl';
    const next = nextRovingIndex(event.key, index, buttons.length, rtl);
    if (next === null) return;
    event.preventDefault();
    setTabStop(buttons, buttons[next]);
    buttons[next].focus();
  };

  return (
    <div
      ref={rootRef}
      role="toolbar"
      aria-label={label}
      onKeyDown={handleKeyDown}
      onFocus={(event) => {
        const buttons = rowButtons(event.currentTarget);
        const focused = buttons.find((button) => button.isSameNode(event.target));
        if (focused) setTabStop(buttons, focused);
      }}
      className={`flex items-center ${className}`.trim()}
    >
      {children}
    </div>
  );
}
