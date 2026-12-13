import { createContext, useContext, type PropsWithChildren, type RefCallback } from 'react';
import { createPortal } from 'react-dom';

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
  return target ? createPortal(children, target) : null;
}
