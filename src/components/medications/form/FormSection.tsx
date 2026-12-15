import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion';

const ease = [0.25, 0.1, 0.25, 1] as const;

function SectionContent({ children, reduced }: { children: ReactNode; reduced: boolean }) {
  const present = useIsPresent();
  return (
    <m.div inert={!present} aria-hidden={present ? undefined : true}
      className={present ? 'min-w-0' : 'pointer-events-none absolute inset-x-0 top-0'}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : present ? 0.24 : 0.16, ease }}>
      {children}
    </m.div>
  );
}

/** Crossfade views and ease between their natural heights. At rest the content sizes itself. */
export function FormSection({ view = 'content', size, show = true, children }: {
  view?: string;
  /** Changes that resize the view in place (no crossfade). */
  size?: string | number;
  show?: boolean;
  children: ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const lastHeight = useRef<number | null>(null);
  const animation = useRef<Animation | null>(null);
  const reduced = !!useReducedMotion();

  useLayoutEffect(() => {
    const box = outer.current, content = inner.current;
    if (!box || !content) return;
    const from = animation.current ? box.getBoundingClientRect().height : lastHeight.current;
    animation.current?.cancel();
    animation.current = null;
    const to = content.offsetHeight;
    if (!reduced && from !== null && Math.abs(to - from) > 1) {
      const resize = box.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 280, easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
      });
      animation.current = resize;
      resize.onfinish = () => { if (animation.current === resize) animation.current = null; };
    }
    lastHeight.current = to;
    const observer = new ResizeObserver(() => { lastHeight.current = content.offsetHeight; });
    observer.observe(content);
    return () => observer.disconnect();
  }, [show, view, size, reduced]);

  useLayoutEffect(() => () => animation.current?.cancel(), []);

  return (
    <div ref={outer} className="min-w-0 overflow-clip">
      <div ref={inner} className="relative flow-root min-w-0">
        <AnimatePresence initial={false}>
          {show && <SectionContent key={view} reduced={reduced}>{children}</SectionContent>}
        </AnimatePresence>
      </div>
    </div>
  );
}
