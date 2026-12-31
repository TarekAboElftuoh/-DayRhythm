import React from 'react';
import type { HabitCadence } from '../../../types/dayrhythm';
import type { DashboardController } from '../useDashboardController';
import { HabitDayChips } from './HabitDayChips';
import { HabitIntervalPicker } from './HabitIntervalPicker';
import { LEAD_DAY_OPTIONS } from '../../../engines/rhythm/habitLeadDays';
import { GlassSelect } from '../../ui/GlassSelect';
import { HabitReveal } from '../HabitReveal';
import { SegmentPill, SteadyLabel } from '../../ui/SegmentedTabs';

const leadDayLabel = (days: number): string =>
  days === 1 ? 'يوم واحد' : days === 2 ? 'يومين' : `${days} أيام`;

const LEAD_DAY_SELECT_OPTIONS = LEAD_DAY_OPTIONS.map((days) => ({
  id: String(days),
  label: leadDayLabel(days),
}));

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
  <div>
    <div className="flex rounded-xl border border-hairline bg-well" role="group" aria-label="التكرار">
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
          className={`dr-press relative flex min-h-11 min-w-11 flex-1 items-center justify-center whitespace-nowrap rounded-xl px-1 text-[13px] cursor-pointer transition-colors focus-visible:-outline-offset-2 ${
            habitCadence === c.id ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)] hover:text-ink'
          }`}
        >
          {habitCadence === c.id && <SegmentPill layoutId="habit-cadence" className="rounded-[10px]" />}
          <SteadyLabel active={habitCadence === c.id}>{c.label}</SteadyLabel>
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
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="min-w-0 flex-1 dr-phone-meta text-xs font-medium text-ink">تظهر قبل موعدها</span>
            <GlassSelect
              label="تظهر قبل موعدها"
              value={String(upcomingLeadDays)}
              options={LEAD_DAY_SELECT_OPTIONS}
              onChange={(id) => setUpcomingLeadDays(Number(id))}
              className="min-w-32 max-w-[52%] shrink-0"
            />
          </div>
        </div>
      )}
    </HabitReveal>
  </div>
);
