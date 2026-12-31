import { SlidersHorizontal } from 'lucide-react';
import type { DynamicHabit, LifeProfile } from '../../../types/dayrhythm';
import { HabitFormHeading } from './HabitFormHeading';
import { HabitPauseControls } from './HabitPauseChip';
import { LockMergeToggle } from './LockMergeToggle';

/** Overlap and pause: side by side on PC, stacked while the pause panel is open. */
export function HabitFormOptions({ locked, onLocked, saved, today, pause, onUpdateHabit }: {
  locked: boolean;
  onLocked: (next: boolean) => void;
  saved: DynamicHabit | undefined;
  today: string;
  pause: LifeProfile['habitPause'];
  onUpdateHabit?: (id: string, patch: DynamicHabit) => void;
}) {
  return (
    <div className="lg:col-start-2 lg:row-start-4">
      <HabitFormHeading icon={<SlidersHorizontal strokeWidth={1.75} />}>خيارات</HabitFormHeading>
      <div className="grid items-start gap-2 lg:has-[>:nth-child(2)]:grid-cols-2 lg:has-[[aria-expanded=true]]:grid-cols-1!">
        <LockMergeToggle locked={locked} onChange={onLocked} />
        {saved && onUpdateHabit && (
          <HabitPauseControls key={saved.id} habit={saved} today={today} pause={pause}
            onHabitDayAction={(habitDayAction) => { const patch = { ...saved, habitDayAction }; onUpdateHabit(saved.id, patch); }} />
        )}
      </div>
    </div>
  );
}
