import { useState } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { CalendarClock } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type { HabitUpcomingListProps } from './HabitUpcomingList';
import { HabitUpcomingSheet } from './HabitUpcomingSheet';

const LABEL = 'العادات المجدولة';

/** Header entry to habits scheduled for other days. Hidden when there are none; the badge counts approaching ones. */
export function HabitUpcomingButton(props: HabitUpcomingListProps) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const near = props.upcoming.length;
  const visible = near + props.later.length > 0;
  // Emptied while open (sync, new day): reset, so it never reopens by itself.
  if (open && !visible) setOpen(false);

  return (
    <>
      <AnimatePresence initial={false}>
        {visible && (
          <m.div
            key="entry"
            className="overflow-clip [overflow-clip-margin:4px]"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 'auto', opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.2, ease: 'easeInOut' }}
          >
            {/* The gap to + lives inside, so it opens and closes with the button. */}
            <div className="w-max pe-2">
              <GlassButton
                size="icon"
                className="relative"
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-label={near > 0 ? `${LABEL}، قادم: ${near}` : LABEL}
                title={LABEL}
              >
                <CalendarClock strokeWidth={1.75} className="size-4" aria-hidden="true" />
                {near > 0 && (
                  <bdi dir="ltr" aria-hidden="true"
                    className="pointer-events-none absolute end-1 top-1 dr-phone-meta text-[11px] font-semibold leading-none font-mono-tabular text-[var(--dr-aqua)]">
                    {near}
                  </bdi>
                )}
              </GlassButton>
            </div>
          </m.div>
        )}
      </AnimatePresence>
      <HabitUpcomingSheet {...props} open={open && visible} onClose={() => setOpen(false)} />
    </>
  );
}
