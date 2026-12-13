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
}> = (p) => (
  <SettingsCard title="اليوم والأوضاع" Icon={CalendarCheck}>
    <div className="grid grid-cols-3 gap-2 w-full">
      <button
        type="button"
        aria-pressed={p.lowEnergyActive}
        onClick={p.onToggleLowEnergyToday}
        className={`${chipClass(p.lowEnergyActive)} w-full min-h-[44px] flex items-center justify-center px-2 [html.theme-sun_&]:border-[var(--sun-hairline)]`}
      >
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <Leaf strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          <span>يوم هادئ</span>
        </span>
      </button>
      <button
        type="button"
        aria-pressed={p.travelActive}
        onClick={p.onOpenTravel}
        className={`${chipClass(p.travelActive)} w-full min-h-[44px] flex items-center justify-center px-2 [html.theme-sun_&]:border-[var(--sun-hairline)]`}
      >
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <Plane strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          <span>{p.travelActive ? 'في السفر' : 'وضع السفر'}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={p.onToggleLanguage}
        className={`${chipClass(false)} w-full min-h-[44px] flex items-center justify-center px-2 [html.theme-sun_&]:border-[var(--sun-hairline)]`}
        title="تبديل اللغة"
      >
        <span className="inline-flex items-center gap-2 whitespace-nowrap">
          <Globe strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          {p.language === 'ar' ? <bdi dir="ltr">English</bdi> : <span>العربية</span>}
        </span>
      </button>
    </div>
  </SettingsCard>
);
