import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { ActiveTab } from '../types/dayrhythm';

/** The page scrolls, except in the borderless Windows shell, where `main` does. */
const scrollerOf = (node: HTMLElement): Element | null =>
  document.documentElement.classList.contains('win-borderless') ? node.closest('main') : document.scrollingElement;

/**
 * Each tab keeps its own scroll position. The leaving tab is still fading out when the scroll changes, so it is
 * shifted by the same distance (`--dr-tab-shift`): otherwise it jumps by the whole scroll distance in one frame.
 */
export function useTabScroll(activeTab: ActiveTab): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement>(null);
  const tab = useRef(activeTab);
  const top = useRef(0);
  const saved = useRef<Partial<Record<ActiveTab, number>>>({});

  // Read from scroll events: by the time a tab change commits, a shorter page has already clamped the scroll.
  useEffect(() => {
    const onScroll = () => { top.current = (ref.current && scrollerOf(ref.current)?.scrollTop) ?? 0; };
    onScroll();
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, []);

  useLayoutEffect(() => {
    const node = ref.current;
    const scroller = node && scrollerOf(node);
    if (!node || !scroller || tab.current === activeTab) return undefined;
    const from = top.current;
    saved.current[tab.current] = from;
    tab.current = activeTab;
    const target = saved.current[activeTab] ?? 0;
    // Parts of the new tab mount one step later: scroll anchoring would add their height to the position on every trip.
    node.style.setProperty('overflow-anchor', 'none');
    let placed = 0;
    const place = () => {
      scroller.scrollTop = target;
      placed = top.current = scroller.scrollTop;
      node.style.setProperty('--dr-tab-shift', `${top.current - from}px`);
    };
    place();
    // Late parts can be what gives the page its full height: finish the restore before that frame is painted,
    // unless something else has scrolled since.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (scroller.scrollTop < target && scroller.scrollTop === placed) place();
    });
    observer?.observe(node);
    // Once faded out (160ms), a kept-mounted tab must not stretch the page from its shifted place.
    const settled = window.setTimeout(() => {
      observer?.disconnect();
      node.style.removeProperty('--dr-tab-shift');
      node.style.removeProperty('overflow-anchor');
    }, 300);
    return () => { window.clearTimeout(settled); observer?.disconnect(); };
  }, [activeTab]);

  return ref;
}
