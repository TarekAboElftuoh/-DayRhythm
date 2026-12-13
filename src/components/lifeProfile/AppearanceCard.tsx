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
      <div className="glass-card flex items-center justify-between gap-3 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 text-start">
        <div className="min-w-0 space-y-1">
          <span className="text-[var(--text-primary)] font-semibold block">تبديل تلقائي مع الشمس</span>
          <span className="text-[var(--text-muted)] block leading-relaxed">
            النهار عند <bdi dir="ltr" className="font-mono-tabular text-[var(--text-primary)]">{sunrise12h}</bdi>
            {' · '}
            الليل عند <bdi dir="ltr" className="font-mono-tabular text-[var(--text-primary)]">{maghrib12h}</bdi>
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
        <div className="pt-3 border-t border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] flex flex-wrap items-center justify-between gap-3 text-xs text-start">
          <div className="flex items-center gap-3 min-w-0">
            {activeBrandLogo?.src && (
              <img
                src={activeBrandLogo.src}
                alt={activeBrandLogo.titleAr}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] shrink-0"
              />
            )}
            <div className="min-w-0 space-y-1">
              <div className="font-semibold text-[var(--text-primary)]">الشعار الحالي</div>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {activeBrandLogo?.titleAr ?? 'أفق الشروق الزجاجي'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenLogoPicker}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] transition-colors cursor-pointer whitespace-nowrap"
          >
            تغيير الشعار
          </button>
        </div>
      )}
    </SettingsCard>
  );
};
