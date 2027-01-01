import { createContext, useContext, type PropsWithChildren, type RefCallback } from 'react';
import { createPortal } from 'react-dom';
import { useIsPresent } from 'framer-motion';
import { GlassButtonGroup } from '../ui/GlassButtonGroup';

export const ScheduleToolbarTarget = createContext<HTMLDivElement | null>(null);

export function ScheduleToolbarSlot({ setTarget }: { setTarget: RefCallback<HTMLDivElement> }) {
  return (
    <div
      ref={setTarget}
      // The narrowest phones get a second line instead of a cut button.
      className="flex h-11 min-w-0 flex-1 items-center gap-2 max-[379px]:h-auto! max-[379px]:overflow-visible overflow-x-auto [scrollbar-width:none] [&>*]:shrink-0"
    />
  );
}

export function ScheduleViewTools({ children }: PropsWithChildren) {
  const target = useContext(ScheduleToolbarTarget);
  const present = useIsPresent();
  // Inside the portal: React key events bubble here, never to the slot's parents.
  // Drop immediately on exit so leaving tabs never duplicate tools beside the incoming tab.
  return target && present ? createPortal(
    <GlassButtonGroup label="أدوات العرض" className="w-max min-w-full gap-2 max-[379px]:w-full max-[379px]:flex-wrap [&>*]:shrink-0">
      {children}
    </GlassButtonGroup>,
    target,
  ) : null;
}
