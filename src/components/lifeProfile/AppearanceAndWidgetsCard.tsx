import React from 'react';
import { Pin, SunMoon } from 'lucide-react';
import type { DailyRhythmPlan, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import {
  resolveSolarMinutes,
  setAutoSunThemeEnabled,
  useAutoSunThemeEnabled,
} from '../../app/autoSunThemeStore';
import { isAndroidNative } from '../../services/androidPermissions';
import { haptic } from '../../services/hapticBridge';
import {
  requestPinAndroidWidget,
  type AndroidWidgetKind,
} from '../../services/widgetDeepLinkBus';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsCard } from './SettingsCard';

const ANDROID_WIDGET_PILLS: ReadonlyArray<{ kind: AndroidWidgetKind; labelAr: string }> = [
  { kind: 'tasks', labelAr: 'المهام' },
  { kind: 'habits', labelAr: 'العادات اليومية' },
  { kind: 'timeline', labelAr: 'المتبقي من اليوم' },
  { kind: 'now_prayers', labelAr: 'الآن والصلوات' },
];

export const AppearanceAndWidgetsCard: React.FC<{
  prayers: PrayerTimeItem[];
  previewPlan: DailyRhythmPlan;
}> = ({ prayers, previewPlan }) => {
  const autoSun = useAutoSunThemeEnabled();
  const { sunriseMin, maghribMin } = resolveSolarMinutes(prayers, previewPlan);
  const sunrise12h = formatMinutes12h(sunriseMin, 'ar');
  const maghrib12h = formatMinutes12h(maghribMin, 'ar');
  const showAndroidWidgets = isAndroidNative();

  return (
    <SettingsCard title="المظهر والودجتس" Icon={SunMoon}>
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

      {showAndroidWidgets && (
        <div className="space-y-2 pt-1">
          <span className="text-zinc-400 block">تثبيت ودجتس على الشاشة الرئيسية</span>
          <div className="grid grid-cols-2 gap-2">
            {ANDROID_WIDGET_PILLS.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => {
                  haptic('tick');
                  requestPinAndroidWidget(item.kind);
                }}
                className="min-h-11 px-3 py-2 rounded-xl border border-white/10 text-zinc-300 hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] transition-colors cursor-pointer flex items-center justify-center gap-1.5 text-xs font-medium"
              >
                <Pin strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.labelAr}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </SettingsCard>
  );
};
