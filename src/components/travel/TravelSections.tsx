import React from 'react';
import { Clock, PauseCircle, Pill, PlayCircle, Repeat } from 'lucide-react';
import type { DynamicHabit, MedicationItem, TravelDeferrableCategory, TravelDurationMode } from '../../types/dayrhythm';
import { CATEGORY_ITEMS, DURATION_CHIPS } from './constants';
import { GlassButton } from '../ui/GlassButton';
import { FluentEmoji } from '../FluentEmoji';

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
    <>
      {/* Section 1: Duration Quick Chips */}
      <div className="mt-5">
        <div className="flex items-center gap-2 mb-2.5">
          <Clock strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
          <h3 className="text-sm font-semibold text-zinc-100">مدة السفر</h3>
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
                className="px-3.5 text-xs font-medium"
              >
                {chip.label}
              </GlassButton>
            );
          })}
        </div>

        {durationMode === 'custom_date' && (
          <div className="mt-3 flex items-center gap-3 glass-card rounded-xl border px-3.5 py-3">
            <label htmlFor="travel-return-date" className="text-xs text-zinc-300 whitespace-nowrap">
              تاريخ العودة:
            </label>
            <input
              id="travel-return-date"
              type="date"
              min={resolvedTodayIso}
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="flex-1 min-h-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[#000000] [html.theme-sun_&]:bg-[#ffffff] px-3 text-xs text-[var(--text-primary)] font-mono-tabular focus:outline-none focus:border-[var(--dr-aqua)]"
            />
          </div>
        )}
      </div>

      {/* Section 2: Active in Travel ("مستمر في السفر") */}
      <div className="mt-5">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm font-semibold text-emerald-300 flex items-center gap-1.5">
            <PlayCircle strokeWidth={1.75} className="w-4 h-4" />
            <span>مستمر في السفر</span>
          </h3>
          <span className="text-xs text-zinc-400">اضغط على أي عنصر لتأجيله</span>
        </div>

        <div className="glass-card rounded-2xl border p-4 space-y-2">
          {/* Immutable Prayers badge */}
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
            <span className="text-emerald-200 font-medium"><FluentEmoji emoji="🕌" size={13} className="align-[-2px] me-1" />الصلوات الخمس</span>
            <span className="text-xs text-emerald-300">مستمرة دائماً</span>
          </div>

          {activeCategories.map(({ id, labelAr, descAr, Icon }) => (
            <GlassButton
              key={id}
              variant="default"
              size="md"
              onClick={() => toggleCategory(id)}
              className="w-full min-h-[44px] justify-between! gap-3 px-3 text-start hover:border-amber-400/40 hover:bg-amber-400/[0.05]"
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
                <span>
                  <span className="block text-xs font-medium text-white">{labelAr}</span>
                  <span className="block text-xs text-zinc-400">{descAr}</span>
                </span>
              </span>
              <span className="text-xs text-amber-300 shrink-0">تأجيل مؤقت</span>
            </GlassButton>
          ))}

          {activeMeds.map((med) => (
            <GlassButton
              key={med.id}
              variant="default"
              size="md"
              onClick={() => toggleMed(med.id)}
              className="w-full min-h-[44px] justify-between! gap-3 px-3 text-start hover:border-amber-400/40 hover:bg-amber-400/[0.05]"
            >
              <span className="flex items-center gap-2.5">
                <Pill strokeWidth={1.75} className="w-4 h-4 text-sky-300 shrink-0" />
                <span>
                  <span className="block text-xs font-medium text-white">{med.name}</span>
                  {med.doseNote && (
                    <span className="block text-xs text-zinc-400">{med.doseNote}</span>
                  )}
                </span>
              </span>
              <span className="text-xs text-amber-300 shrink-0">تأجيل مؤقت</span>
            </GlassButton>
          ))}

          {activeHabits.map((habit) => (
            <GlassButton
              key={habit.id}
              variant="default"
              size="md"
              onClick={() => toggleHabit(habit.id)}
              className="w-full min-h-[44px] justify-between! gap-3 px-3 text-start hover:border-amber-400/40 hover:bg-amber-400/[0.05]"
            >
              <span className="flex items-center gap-2.5">
                <Repeat strokeWidth={1.75} className="w-4 h-4 text-violet-300 shrink-0" />
                <span className="block text-xs font-medium text-white">{habit.title}</span>
              </span>
              <span className="text-xs text-amber-300 shrink-0">تأجيل مؤقت</span>
            </GlassButton>
          ))}

          {activeCategories.length === 0 && activeMeds.length === 0 && activeHabits.length === 0 && (
            <p className="text-xs text-zinc-500 text-center py-2">
              تم تأجيل جميع الفئات والأدوية والعادات القابلة للتأجيل
            </p>
          )}
        </div>
      </div>

      {/* Section 3: Deferred in Travel ("مؤجل في السفر") */}
      <div className="mt-4">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm font-semibold text-amber-300 flex items-center gap-1.5">
            <PauseCircle strokeWidth={1.75} className="w-4 h-4" />
            <span>مؤجل في السفر</span>
            {totalDeferredCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-200 text-xs font-mono-tabular">
                {totalDeferredCount}
              </span>
            )}
          </h3>
          <span className="text-xs text-zinc-400">اضغط للاستعادة</span>
        </div>

        <div className="rounded-2xl border border-amber-400/20 bg-amber-400/[0.03] p-3 space-y-2">
          {totalDeferredCount === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-2">
              لا توجد تنبيهات مؤجلة — كل شيء يعمل كالمعتاد
            </p>
          ) : (
            <>
              {pausedCategories.map(({ id, labelAr, Icon }) => (
                <GlassButton
                  key={id}
                  variant="default"
                  size="md"
                  onClick={() => toggleCategory(id)}
                  className="w-full min-h-[44px] justify-between! gap-3 px-3 text-start border-amber-400/30 bg-amber-400/10 hover:bg-emerald-400/10 hover:border-emerald-400/40"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-xs font-medium text-amber-100">{labelAr}</span>
                  </span>
                  <span className="text-xs text-emerald-300 shrink-0">استعادة</span>
                </GlassButton>
              ))}

              {pausedMeds.map((med) => (
                <GlassButton
                  key={med.id}
                  variant="default"
                  size="md"
                  onClick={() => toggleMed(med.id)}
                  className="w-full min-h-[44px] justify-between! gap-3 px-3 text-start border-amber-400/30 bg-amber-400/10 hover:bg-emerald-400/10 hover:border-emerald-400/40"
                >
                  <span className="flex items-center gap-2.5">
                    <Pill strokeWidth={1.75} className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-xs font-medium text-amber-100">{med.name}</span>
                  </span>
                  <span className="text-xs text-emerald-300 shrink-0">استعادة</span>
                </GlassButton>
              ))}

              {pausedHabits.map((habit) => (
                <GlassButton
                  key={habit.id}
                  variant="default"
                  size="md"
                  onClick={() => toggleHabit(habit.id)}
                  className="w-full min-h-[44px] justify-between! gap-3 px-3 text-start border-amber-400/30 bg-amber-400/10 hover:bg-emerald-400/10 hover:border-emerald-400/40"
                >
                  <span className="flex items-center gap-2.5">
                    <Repeat strokeWidth={1.75} className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="text-xs font-medium text-amber-100">{habit.title}</span>
                  </span>
                  <span className="text-xs text-emerald-300 shrink-0">استعادة</span>
                </GlassButton>
              ))}
            </>
          )}
        </div>
      </div>

    </>
  );
};
