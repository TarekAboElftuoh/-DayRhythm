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
  isMobile?: boolean;
  includeBiweeklyPcCleanup?: boolean;
  onToggleBiweeklyPcCleanup?: (v: boolean) => void;
}> = (p) => (
  <SettingsCard title="اليوم والأوضاع" Icon={CalendarCheck}>
    <div className="grid grid-cols-3 gap-2 w-full">
      <button type="button" aria-pressed={p.lowEnergyActive} onClick={p.onToggleLowEnergyToday} className={`${chipClass(p.lowEnergyActive)} w-full flex items-center justify-center`}>
        <span className="inline-flex items-center gap-1.5">
          <Leaf strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          {p.lowEnergyActive ? '✓ يوم هادئ' : 'يوم هادئ'}
        </span>
      </button>
      <button type="button" aria-pressed={p.travelActive} onClick={p.onOpenTravel} className={`${chipClass(p.travelActive)} w-full flex items-center justify-center`}>
        <span className="inline-flex items-center gap-1.5">
          <Plane strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          {p.travelActive ? 'في السفر' : 'وضع السفر'}
        </span>
      </button>
      <button type="button" onClick={p.onToggleLanguage} className={`${chipClass(false)} w-full flex items-center justify-center`} title="عربي ↔ English">
        <span className="inline-flex items-center gap-1.5">
          <Globe strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          {p.language === 'ar' ? 'English' : 'العربية'}
        </span>
      </button>
    </div>
  </SettingsCard>
);
