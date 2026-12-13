import { useId, useLayoutEffect, useRef } from 'react';

const EDGE = 28;
const GAP = 8;

// Request fresh viewport coordinates asynchronously, even when scrolling
// doesn't change the intersection ratio of a fully visible trigger.
export function observeViewportRect(target: Element, update: (rect: DOMRectReadOnly) => void) {
  const observer = new IntersectionObserver(([entry]) => {
    if (entry) update(entry.boundingClientRect);
  });
  const measure = () => {
    observer.unobserve(target);
    observer.observe(target);
  };
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
  resize?.observe(target);
  observer.observe(target);
  window.addEventListener('resize', measure);
  window.addEventListener('scroll', measure, true);
  window.visualViewport?.addEventListener('resize', measure);
  window.visualViewport?.addEventListener('scroll', measure);
  return () => {
    resize?.disconnect();
    observer.disconnect();
    window.removeEventListener('resize', measure);
    window.removeEventListener('scroll', measure, true);
    window.visualViewport?.removeEventListener('resize', measure);
    window.visualViewport?.removeEventListener('scroll', measure);
  };
}

/** Attach the refs to a trigger and a fixed panel sized within the viewport gutters. */
export function useAnchoredPopover<
  Anchor extends HTMLElement = HTMLButtonElement,
  Panel extends HTMLElement = HTMLDivElement,
>(open: boolean) {
  const id = useId();
  const anchorRef = useRef<Anchor>(null);
  const panelRef = useRef<Panel>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!open || !anchor || !panel || typeof window === 'undefined') return;

    if (typeof CSS !== 'undefined' && CSS.supports('(position-anchor: --dr) and (top: anchor(bottom)) and (position-try-fallbacks: flip-block)')) {
      const name = `--dr-popover-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      anchor.style.setProperty('anchor-name', name);
      panel.style.setProperty('position-anchor', name);
      panel.classList.add('dr-anchored-popover');
      return () => {
        anchor.style.removeProperty('anchor-name');
        panel.style.removeProperty('position-anchor');
        panel.classList.remove('dr-anchored-popover');
      };
    }

    const viewport = window.visualViewport;
    let rect: DOMRectReadOnly | undefined;
    let size: DOMRectReadOnly | undefined;
    const position = () => {
      if (!rect || !size) return;
      const { width, height } = size;
      const minLeft = (viewport?.offsetLeft ?? 0) + EDGE;
      const minTop = (viewport?.offsetTop ?? 0) + EDGE;
      const maxLeft = minLeft + (viewport?.width ?? window.innerWidth) - width - 2 * EDGE;
      const maxTop = minTop + (viewport?.height ?? window.innerHeight) - height - 2 * EDGE;
      const below = rect.bottom + GAP;
      const above = rect.top - height - GAP;
      const top = below > maxTop && above >= minTop ? above : below;

      panel.style.left = `${Math.max(minLeft, Math.min(rect.right - width, maxLeft))}px`;
      panel.style.top = `${Math.max(minTop, Math.min(top, maxTop))}px`;
      panel.style.removeProperty('opacity');
    };

    panel.style.opacity = '0';
    const stopAnchor = observeViewportRect(anchor, (next) => { rect = next; position(); });
    const stopPanel = observeViewportRect(panel, (next) => { size = next; position(); });
    return () => {
      stopAnchor();
      stopPanel();
      panel.style.removeProperty('opacity');
      panel.style.removeProperty('left');
      panel.style.removeProperty('top');
    };
  }, [open, id]);

  return { anchorRef, panelRef };
}
