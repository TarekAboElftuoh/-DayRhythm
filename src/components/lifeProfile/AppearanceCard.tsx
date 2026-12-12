import React from 'react';
import { SunMoon } from 'lucide-react';
import type { DailyRhythmPlan, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import {
  resolveSolarMinutes,
  setAutoSunThemeEnabled,
  useAutoSunThemeEnabled,
} from '../../app/autoSunThemeStore';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsCard } from './SettingsCard';

export const AppearanceCard: React.FC<{
  prayers: PrayerTimeItem[];
  previewPlan: DailyRhythmPlan;
  activeBrandLogo?: { titleAr: string; src: string; isDefault?: boolean } | null;
  onOpenLogoPicker?: () => void;
}> = ({ prayers, previewPlan, activeBrandLogo, onOpenLogoPicker }) => {
  const autoSun = useAutoSunThemeEnabled();
  const { sunriseMin, maghribMin } = resolveSolarMinutes(prayers, previewPlan);
  const sunrise12h = formatMinutes12h(sunriseMin, 'ar');
  const maghrib12h = formatMinutes12h(maghribMin, 'ar');

  return (
    <SettingsCard title="المظهر والشعار" Icon={SunMoon}>
      <div className="glass-card flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3">
        <div className="min-w-0 space-y-1">
          <span className="text-zinc-200 font-semibold block">تبديل تلقائي مع الشمس</span>
          <span className="text-zinc-400 block leading-relaxed">
            شمس عند <bdi dir="ltr" className="font-mono-tabular text-zinc-300">{sunrise12h}</bdi>
            {' · '}
            ليل عند <bdi dir="ltr" className="font-mono-tabular text-zinc-300">{maghrib12h}</bdi>
          </span>
        </div>
        <GlassSwitch
          checked={autoSun}
          ariaLabel="تبديل تلقائي مع الشمس"
          onChange={(checked) => {
            haptic('tick');
            setAutoSunThemeEnabled(checked);
          }}
        />
      </div>

      {onOpenLogoPicker && (
        <div className="pt-3 border-t border-[var(--border-locked)] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            {activeBrandLogo?.src && (
              <img
                src={activeBrandLogo.src}
                alt={activeBrandLogo.titleAr}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border border-[var(--border-subtle)] shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="font-semibold text-[var(--text-primary)]">
                شعار البرنامج: {activeBrandLogo?.titleAr ?? 'أفق الشروق الزجاجي'}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                الشعار الافتراضي «أفق الشروق الزجاجي»، ويمكنك التبديل لبقية التصميمات بأي وقت من هنا.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenLogoPicker}
            className="min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] transition-colors cursor-pointer whitespace-nowrap"
          >
            تغيير اللوجو
          </button>
        </div>
      )}
    </SettingsCard>
  );
};
