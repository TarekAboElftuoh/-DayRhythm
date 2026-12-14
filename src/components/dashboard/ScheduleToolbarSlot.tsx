import { Children, createContext, useContext, type PropsWithChildren, type RefCallback } from 'react';
import { createPortal } from 'react-dom';
import { GlassButtonGroup } from '../ui/GlassButtonGroup';

export const ScheduleToolbarTarget = createContext<HTMLDivElement | null>(null);

export function ScheduleToolbarSlot({ setTarget }: { setTarget: RefCallback<HTMLDivElement> }) {
  return (
    <div
      ref={setTarget}
      className="min-w-0 empty:hidden overflow-x-auto [scrollbar-width:none]"
    />
  );
}

export function ScheduleViewTools({ children }: PropsWithChildren) {
  const target = useContext(ScheduleToolbarTarget);
  if (!target || Children.toArray(children).length === 0) return null;
  // Inside the portal: React key events bubble here, never to the slot's parents.
  return createPortal(
    <GlassButtonGroup label="أدوات العرض" className="w-max min-w-full gap-2 [&>*]:shrink-0">
      {children}
    </GlassButtonGroup>,
    target,
  );
}
