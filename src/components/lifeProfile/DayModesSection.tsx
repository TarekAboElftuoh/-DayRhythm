import React from 'react';
import { CalendarCheck, Globe, Leaf, Plane } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { SettingsCard, chipClass } from './SettingsCard';

export const DayModesSection: React.FC<{
  language: AppLanguage;
  onToggleLanguage: () => void;
  lowEnergyActive: boolean;
  onToggleLowEnergyToday: () => void;
  travelActive: boolean;
  onOpenTravel: () => void;
  isMobile: boolean;
  includeBiweeklyPcCleanup: boolean;
  onToggleBiweeklyPcCleanup?: (v: boolean) => void;
}> = (p) => (
  <SettingsCard title="اليوم والأوضاع" Icon={CalendarCheck}>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-pressed={p.lowEnergyActive} onClick={p.onToggleLowEnergyToday} className={chipClass(p.lowEnergyActive)}>
        <span className="inline-flex items-center gap-1.5">
          <Leaf strokeWidth={1.75} className="w-4 h-4" />
          {p.lowEnergyActive ? '✓ يوم هادئ' : 'يوم هادئ'}
        </span>
      </button>
      <button type="button" aria-pressed={p.travelActive} onClick={p.onOpenTravel} className={chipClass(p.travelActive)}>
        <span className="inline-flex items-center gap-1.5">
          <Plane strokeWidth={1.75} className="w-4 h-4" />
          {p.travelActive ? 'في السفر' : 'وضع السفر'}
        </span>
      </button>
      <button type="button" onClick={p.onToggleLanguage} className={chipClass(false)} title="عربي ↔ English">
        <span className="inline-flex items-center gap-1.5">
          <Globe strokeWidth={1.75} className="w-4 h-4" />
          {p.language === 'ar' ? 'English' : 'العربية'}
        </span>
      </button>
      {!p.isMobile && p.onToggleBiweeklyPcCleanup && (
        <button
          type="button"
          aria-pressed={p.includeBiweeklyPcCleanup}
          onClick={() => p.onToggleBiweeklyPcCleanup?.(!p.includeBiweeklyPcCleanup)}
          className={chipClass(p.includeBiweeklyPcCleanup)}
          title="تذكير دوري بصيانة ونظافة جهاز الكمبيوتر"
        >
          💻 صيانة الكمبيوتر (جمعة كل أسبوعين)
        </button>
      )}
    </div>
  </SettingsCard>
);
