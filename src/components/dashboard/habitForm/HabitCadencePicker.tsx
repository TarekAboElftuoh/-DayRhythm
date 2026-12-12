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

/** Cadence chips over a fixed-height area, so switching cadence never changes the layout. */
export const HabitCadencePicker: React.FC<Props> = ({
  habitCadence, setHabitCadence, habitDaysOfWeek, setHabitDaysOfWeek, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso,
}) => (
  <div className="space-y-2 lg:col-start-2 lg:row-start-4">
    <div className="flex gap-1.5" role="group" aria-label="التكرار">
      {CADENCES.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={habitCadence === c.id}
          onClick={() => setHabitCadence(c.id)}
          className={`flex-1 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
            habitCadence === c.id ? 'bg-[var(--dr-aqua)]/20 border-[var(--dr-aqua)]/50 text-[var(--dr-aqua)]' : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-muted)] hover:bg-[var(--border-locked)]'
          }`}
        >
          {c.label}
        </button>
      ))}
    </div>
    <div className="h-[100px] space-y-2">
      {habitCadence !== 'monthly' && (
        <HabitDayChips
          habitCadence={habitCadence} setHabitCadence={setHabitCadence}
          habitDaysOfWeek={habitDaysOfWeek} setHabitDaysOfWeek={setHabitDaysOfWeek}
        />
      )}
      {habitCadence === 'biweekly' && (
        <p className="text-[11px] text-[var(--text-muted)]">يبدأ العدّ من {habitBiweeklyStartIso || 'اليوم'}: الأيام المختارة أسبوعاً بعد أسبوع.</p>
      )}
      {habitCadence === 'monthly' && <HabitMonthDayGrid value={habitDayOfMonth} onChange={setHabitDayOfMonth} />}
    </div>
  </div>
);
