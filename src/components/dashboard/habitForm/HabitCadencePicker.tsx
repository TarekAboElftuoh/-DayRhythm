import React from 'react';
import type { HabitCadence } from '../../../types/dayrhythm';
import type { DashboardController } from '../useDashboardController';
import { HabitDayChips } from './HabitDayChips';
import { HabitMonthDayGrid } from './HabitMonthDayGrid';

const CADENCES: Array<{ id: HabitCadence; label: string }> = [
  { id: 'daily', label: 'يومي' },
  { id: 'weekly', label: 'أسبوعي' },
  { id: 'biweekly', label: 'كل أسبوعين' },
  { id: 'monthly', label: 'شهري' },
];

type Props = Pick<
  DashboardController,
  | 'habitCadence' | 'setHabitCadence' | 'habitDaysOfWeek' | 'setHabitDaysOfWeek'
  | 'habitDayOfMonth' | 'setHabitDayOfMonth' | 'habitBiweeklyStartIso'
>;

/** Cadence chips; weekday selector stays hidden when daily cadence is active. */
export const HabitCadencePicker: React.FC<Props> = ({
  habitCadence, setHabitCadence, habitDaysOfWeek, setHabitDaysOfWeek, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso,
}) => (
  <div className="space-y-2 lg:col-start-2 lg:row-start-4">
    <div className="flex gap-2" role="group" aria-label="التكرار">
      {CADENCES.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={habitCadence === c.id}
          onClick={() => setHabitCadence(c.id)}
          className={`flex-1 min-h-11 px-2 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
            habitCadence === c.id
              ? 'bg-[var(--dr-aqua)]/15 border-[var(--dr-aqua)]/50 text-[var(--dr-ink-on-wash)]'
              : 'border-[var(--dr-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          {c.label}
        </button>
      ))}
    </div>
    {habitCadence !== 'daily' && (
      <div className="space-y-2">
        {(habitCadence === 'weekly' || habitCadence === 'biweekly') && (
          <HabitDayChips
            habitCadence={habitCadence} setHabitCadence={setHabitCadence}
            habitDaysOfWeek={habitDaysOfWeek} setHabitDaysOfWeek={setHabitDaysOfWeek}
          />
        )}
        {habitCadence === 'biweekly' && (
          <p className="text-xs text-[var(--text-muted)]">
            يبدأ العد من{' '}
            {habitBiweeklyStartIso ? (
              <bdi dir="ltr" className="tabular-nums">{habitBiweeklyStartIso}</bdi>
            ) : (
              'اليوم'
            )}
            {' '}· أسبوعاً بعد أسبوع
          </p>
        )}
        {habitCadence === 'monthly' && <HabitMonthDayGrid value={habitDayOfMonth} onChange={setHabitDayOfMonth} />}
      </div>
    )}
  </div>
);
