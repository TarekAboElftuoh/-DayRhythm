import React from 'react';
import { Clock, PauseCircle, Pill, PlayCircle, Repeat, ShieldCheck } from 'lucide-react';
import type { DynamicHabit, MedicationItem, TravelDeferrableCategory, TravelDurationMode } from '../../types/dayrhythm';
import { CATEGORY_ITEMS, DURATION_CHIPS } from './constants';
import { GlassButton } from '../ui/GlassButton';

const DURATION_LABEL_MSA: Partial<Record<TravelDurationMode, string>> = {
  until_return: 'مفتوح حتى العودة',
  '1d': 'يوم',
  '2d': 'يومان',
  '7d': 'أسبوع',
  '14d': 'أسبوعان',
  custom_date: 'تاريخ محدد',
};

const CATEGORY_LABEL_MSA: Partial<Record<TravelDeferrableCategory, string>> = {
  water: 'الماء',
};

const TravelItemRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  actionLabel: string;
  deferred?: boolean;
  onClick: () => void;
}> = ({ icon, title, subtitle, actionLabel, deferred = false, onClick }) => (
  <GlassButton
    variant="default"
    size="md"
    onClick={onClick}
    className={`w-full min-h-[44px] justify-between! gap-3 px-3 text-start ${
      deferred
        ? 'border-amber-400/30 [html.theme-sun_&]:border-amber-600/30 bg-amber-400/10 [html.theme-sun_&]:bg-amber-500/[0.08] hover:bg-emerald-400/10 hover:border-emerald-400/40'
        : 'hover:border-amber-400/40 hover:bg-amber-400/[0.05]'
    }`}
  >
    <span className="flex items-center gap-2 min-w-0">
      {icon}
      <span className="min-w-0">
        <span className={`block text-xs font-medium truncate ${deferred ? 'text-amber-100' : 'text-[var(--text-primary)]'}`}>
          {title}
        </span>
        {subtitle && <span className="block text-xs text-[var(--text-muted)] truncate">{subtitle}</span>}
      </span>
    </span>
    <span className={`text-xs shrink-0 ${deferred ? 'text-emerald-300' : 'text-amber-300'}`}>{actionLabel}</span>
  </GlassButton>
);

export const TravelSections: React.FC<{
  durationMode: TravelDurationMode;
  setDurationMode: (m: TravelDurationMode) => void;
  customDate: string;
  setCustomDate: (d: string) => void;
  resolvedTodayIso: string;
  deferredCategories: TravelDeferrableCategory[];
  toggleCategory: (cat: TravelDeferrableCategory) => void;
  medications: MedicationItem[];
  deferredMedIds: string[];
  toggleMed: (medId: string) => void;
  habits: DynamicHabit[];
  deferredHabitIds: string[];
  toggleHabit: (habitId: string) => void;
}> = ({
  durationMode, setDurationMode, customDate, setCustomDate, resolvedTodayIso,
  deferredCategories, toggleCategory, medications, deferredMedIds, toggleMed,
  habits, deferredHabitIds, toggleHabit,
}) => {
  const activeCategories = CATEGORY_ITEMS.filter((c) => !deferredCategories.includes(c.id));
  const pausedCategories = CATEGORY_ITEMS.filter((c) => deferredCategories.includes(c.id));
  const activeMeds = medications.filter((m) => !deferredMedIds.includes(m.id));
  const pausedMeds = medications.filter((m) => deferredMedIds.includes(m.id));
  const activeHabits = habits.filter((h) => !deferredHabitIds.includes(h.id));
  const pausedHabits = habits.filter((h) => deferredHabitIds.includes(h.id));
  const totalDeferredCount = pausedCategories.length + pausedMeds.length + pausedHabits.length;

  return (
    <div className="mt-3 space-y-4 text-start">
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Clock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">مدة السفر</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          {DURATION_CHIPS.map((chip) => {
            const selected = durationMode === chip.id;
            return (
              <GlassButton
                key={chip.id}
                variant={selected ? 'pill-active' : 'pill'}
                size="md"
                aria-pressed={selected}
                onClick={() => setDurationMode(chip.id)}
                className="min-h-[44px] px-3 text-xs font-medium"
              >
                {DURATION_LABEL_MSA[chip.id] ?? chip.label}
              </GlassButton>
            );
          })}
        </div>

        {durationMode === 'custom_date' && (
          <div className="mt-3 flex items-center gap-3 glass-card rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-2">
            <label htmlFor="travel-return-date" className="text-xs text-[var(--text-primary)] whitespace-nowrap">
              تاريخ العودة
            </label>
            <input
              id="travel-return-date"
              type="date"
              min={resolvedTodayIso}
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="flex-1 min-h-[44px] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] font-mono-tabular focus:outline-none focus:border-[var(--dr-aqua)]"
            />
          </div>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
            <PlayCircle strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>مستمر في السفر</span>
          </h3>
          <span className="text-xs text-[var(--text-muted)]">اضغط للتأجيل</span>
        </div>

        <div className="glass-card rounded-2xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 [html.theme-sun_&]:border-emerald-600/30 text-xs">
            <span className="text-emerald-200 font-medium inline-flex items-center gap-2">
              <ShieldCheck strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>الصلوات الخمس</span>
            </span>
            <span className="text-xs text-emerald-300 shrink-0">مستمرة دائماً</span>
          </div>

          {activeCategories.map(({ id, labelAr, descAr, Icon }) => (
            <TravelItemRow
              key={id}
              icon={<Icon className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />}
              title={CATEGORY_LABEL_MSA[id] ?? labelAr}
              subtitle={descAr}
              actionLabel="تأجيل"
              onClick={() => toggleCategory(id)}
            />
          ))}

          {activeMeds.map((med) => (
            <TravelItemRow
              key={med.id}
              icon={<Pill strokeWidth={1.75} className="w-4 h-4 text-sky-300 shrink-0" />}
              title={med.name}
              subtitle={med.doseNote || undefined}
              actionLabel="تأجيل"
              onClick={() => toggleMed(med.id)}
            />
          ))}

          {activeHabits.map((habit) => (
            <TravelItemRow
              key={habit.id}
              icon={<Repeat strokeWidth={1.75} className="w-4 h-4 text-violet-300 shrink-0" />}
              title={habit.title}
              actionLabel="تأجيل"
              onClick={() => toggleHabit(habit.id)}
            />
          ))}

          {activeCategories.length === 0 && activeMeds.length === 0 && activeHabits.length === 0 && (
            <p className="text-xs text-[var(--text-muted)] text-center py-2">
              جميع العناصر القابلة للتأجيل مؤجلة حالياً
            </p>
          )}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-sm font-semibold text-amber-300 flex items-center gap-2">
            <PauseCircle strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>مؤجل في السفر</span>
            {totalDeferredCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-200 text-xs font-mono-tabular">
                {totalDeferredCount}
              </span>
            )}
          </h3>
          <span className="text-xs text-[var(--text-muted)]">اضغط للاستعادة</span>
        </div>

        <div className="rounded-2xl border border-amber-400/25 [html.theme-sun_&]:border-amber-600/30 bg-amber-400/[0.04] [html.theme-sun_&]:bg-amber-500/[0.06] p-3 space-y-2">
          {totalDeferredCount === 0 ? (
            <p className="text-xs text-[var(--text-muted)] text-center py-2">
              لا توجد عناصر مؤجلة حالياً
            </p>
          ) : (
            <>
              {pausedCategories.map(({ id, labelAr, Icon }) => (
                <TravelItemRow
                  key={id}
                  icon={<Icon className="w-4 h-4 text-amber-300 shrink-0" />}
                  title={CATEGORY_LABEL_MSA[id] ?? labelAr}
                  actionLabel="استعادة"
                  deferred
                  onClick={() => toggleCategory(id)}
                />
              ))}

              {pausedMeds.map((med) => (
                <TravelItemRow
                  key={med.id}
                  icon={<Pill strokeWidth={1.75} className="w-4 h-4 text-amber-300 shrink-0" />}
                  title={med.name}
                  actionLabel="استعادة"
                  deferred
                  onClick={() => toggleMed(med.id)}
                />
              ))}

              {pausedHabits.map((habit) => (
                <TravelItemRow
                  key={habit.id}
                  icon={<Repeat strokeWidth={1.75} className="w-4 h-4 text-amber-300 shrink-0" />}
                  title={habit.title}
                  actionLabel="استعادة"
                  deferred
                  onClick={() => toggleHabit(habit.id)}
                />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
