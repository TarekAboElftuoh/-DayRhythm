import { createContext, useContext, type PropsWithChildren, type RefCallback } from 'react';
import { createPortal } from 'react-dom';
import { GlassButtonGroup } from '../ui/GlassButtonGroup';

export const ScheduleToolbarTarget = createContext<HTMLDivElement | null>(null);

export function ScheduleToolbarSlot({ setTarget }: { setTarget: RefCallback<HTMLDivElement> }) {
  return (
    <div
      ref={setTarget}
      className="flex h-11 min-w-0 flex-1 items-center gap-2 overflow-x-auto [scrollbar-width:none] [&>*]:shrink-0"
    />
  );
}

export function ScheduleViewTools({ children }: PropsWithChildren) {
  const target = useContext(ScheduleToolbarTarget);
  // Inside the portal: React key events bubble here, never to the slot's parents.
  return target ? createPortal(
    <GlassButtonGroup label="أدوات العرض" className="w-max min-w-full gap-2 [&>*]:shrink-0">
      {children}
    </GlassButtonGroup>,
    target,
  ) : null;
}
