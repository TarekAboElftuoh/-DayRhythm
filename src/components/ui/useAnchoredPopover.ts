import { useLayoutEffect, useRef } from 'react';

const EDGE = 28;
const GAP = 8;

/** Attach the refs to a trigger and a fixed panel sized within the viewport gutters. */
export function useAnchoredPopover<
  Anchor extends HTMLElement = HTMLButtonElement,
  Panel extends HTMLElement = HTMLDivElement,
>(open: boolean) {
  const anchorRef = useRef<Anchor>(null);
  const panelRef = useRef<Panel>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!open || !anchor || !panel || typeof window === 'undefined') return;

    const viewport = window.visualViewport;
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const { width, height } = panel.getBoundingClientRect();
      const minLeft = (viewport?.offsetLeft ?? 0) + EDGE;
      const minTop = (viewport?.offsetTop ?? 0) + EDGE;
      const maxLeft = minLeft + (viewport?.width ?? document.documentElement.clientWidth) - width - 2 * EDGE;
      const maxTop = minTop + (viewport?.height ?? window.innerHeight) - height - 2 * EDGE;
      const below = rect.bottom + GAP;
      const above = rect.top - height - GAP;
      const top = below > maxTop && above >= minTop ? above : below;

      panel.style.left = `${Math.max(minLeft, Math.min(rect.right - width, maxLeft))}px`;
      panel.style.top = `${Math.max(minTop, Math.min(top, maxTop))}px`;
    };

    position();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(anchor);
    observer?.observe(panel);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
    };
  }, [open]);

  return { anchorRef, panelRef };
}
