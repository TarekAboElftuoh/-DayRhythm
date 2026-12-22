import React from 'react';
import type { HabitCadence } from '../../../types/dayrhythm';
import type { DashboardController } from '../useDashboardController';
import { HabitDayChips } from './HabitDayChips';
import { HabitIntervalPicker } from './HabitIntervalPicker';
import { LEAD_DAY_OPTIONS } from '../../../engines/rhythm/habitLeadDays';
import { HabitReveal } from '../HabitReveal';

const CADENCES: Array<{ id: HabitCadence; label: string }> = [
  { id: 'daily', label: 'يومي' },
  { id: 'weekly', label: 'أسبوعي' },
  { id: 'biweekly', label: 'كل أسبوعين' },
  { id: 'monthly', label: 'كل فترة' },
];

type Props = Pick<
  DashboardController,
  | 'upcomingLeadDays' | 'setUpcomingLeadDays'
  | 'habitCadence' | 'setHabitCadence' | 'habitDaysOfWeek' | 'setHabitDaysOfWeek'
  | 'habitDayOfMonth' | 'habitBiweeklyStartIso' | 'habitIntervalDays' | 'setHabitIntervalDays' | 'habitIntervalStartIso'
>;

/** Cadence chips; weekday selector stays hidden when daily cadence is active. */
export const HabitCadencePicker: React.FC<Props> = ({
  habitCadence, setHabitCadence, habitDaysOfWeek, setHabitDaysOfWeek, habitDayOfMonth, habitBiweeklyStartIso,
  habitIntervalDays, setHabitIntervalDays, habitIntervalStartIso,
  upcomingLeadDays, setUpcomingLeadDays,
}) => (
  <div className="lg:col-start-2 lg:row-start-4">
    <div className="flex gap-2" role="group" aria-label="التكرار">
      {CADENCES.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={habitCadence === c.id}
          onClick={(event) => {
            const group = event.currentTarget.parentElement?.parentElement;
            setHabitCadence(c.id);
            if (c.id !== 'daily') requestAnimationFrame(() => group?.scrollIntoView({ block: 'nearest' }));
          }}
          className={`dr-press dr-press--chip flex-1 min-h-11 px-2 py-2 rounded-xl dr-phone-meta text-xs font-semibold border cursor-pointer transition-colors ${
            habitCadence === c.id
              ? 'bg-[var(--dr-aqua)]/15 border-[var(--dr-aqua)]/50 text-[var(--dr-ink-on-wash)]'
              : 'border-hairline bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-ink'
          }`}
        >
          {c.label}
        </button>
      ))}
    </div>
    <HabitReveal>
      {habitCadence !== 'daily' && (
        <div className="pt-2 space-y-2">
          {(habitCadence === 'weekly' || habitCadence === 'biweekly') && (
            <HabitDayChips
              habitCadence={habitCadence} setHabitCadence={setHabitCadence}
              habitDaysOfWeek={habitDaysOfWeek} setHabitDaysOfWeek={setHabitDaysOfWeek}
            />
          )}
          {habitCadence === 'biweekly' && (
            <p className="dr-phone-meta text-xs text-[var(--text-muted)]">
              يبدأ العد من{' '}
              {habitBiweeklyStartIso ? (
                <bdi dir="ltr" className="tabular-nums">{habitBiweeklyStartIso}</bdi>
              ) : (
                'اليوم'
              )}
              {' '}· أسبوعاً بعد أسبوع
            </p>
          )}
          {habitCadence === 'monthly' && (
            <HabitIntervalPicker days={habitIntervalDays} onChange={setHabitIntervalDays} startIso={habitIntervalStartIso} dayOfMonth={habitDayOfMonth} />
          )}
          <fieldset className="min-w-0">
            <legend className="dr-phone-meta text-xs font-medium text-ink">إظهار العادة قبل موعدها (بالأيام)</legend>
            <div className="flex flex-wrap gap-1 pt-1">
              {LEAD_DAY_OPTIONS.map((days) => (
                <button
                  key={days} type="button" aria-pressed={days === upcomingLeadDays}
                  onClick={() => setUpcomingLeadDays(days)}
                  className="dr-press flex-1 min-w-[44px] min-h-[44px] rounded-xl border border-hairline dr-phone-body text-sm font-medium text-ink transition-colors duration-200 motion-reduce:transition-none aria-pressed:border-[var(--dr-aqua)] aria-pressed:bg-[var(--dr-aqua)]/15"
                >
                  <bdi dir="ltr">{days}</bdi>
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </HabitReveal>
  </div>
);
