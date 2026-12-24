import React from 'react';
import { Globe, Leaf, Plane } from 'lucide-react';
import type { AppLanguage } from '../../types/dayrhythm';
import { SettingsCard, chipClass } from './SettingsCard';
import { FastingDayRow, type FastingDayControl } from './FastingDayRow';

export const DayModesSection: React.FC<{
  language: AppLanguage;
  onToggleLanguage: () => void;
  lowEnergyActive: boolean;
  onToggleLowEnergyToday: () => void;
  travelActive: boolean;
  onOpenTravel: () => void;
  fastingDay?: FastingDayControl;
}> = (p) => (
  <SettingsCard title="اليوم والأوضاع" topic="days">
    {/* One child for the card, so a hidden fasting row adds no gap. */}
    <div>
    <div className="grid grid-cols-3 gap-2 w-full">
      <button
        type="button"
        aria-pressed={p.lowEnergyActive}
        onClick={p.onToggleLowEnergyToday}
        className={`${chipClass(p.lowEnergyActive)} w-full min-h-[44px]! min-w-0 flex items-center justify-center px-1.5! sm:px-2.5! text-[11px]! whitespace-nowrap overflow-hidden sun:border-hairline`}
      >
        <span className="inline-flex items-center gap-1">
          <Leaf strokeWidth={1.75} className="size-3.5 shrink-0" />
          <span>يوم هادئ</span>
        </span>
      </button>
      <button
        type="button"
        aria-pressed={p.travelActive}
        onClick={p.onOpenTravel}
        className={`${chipClass(p.travelActive)} w-full min-h-[44px]! min-w-0 flex items-center justify-center px-1.5! sm:px-2.5! text-[11px]! whitespace-nowrap overflow-hidden sun:border-hairline`}
      >
        <span className="inline-flex items-center gap-1">
          <Plane strokeWidth={1.75} className="size-3.5 shrink-0" />
          <span>{p.travelActive ? 'في السفر' : 'وضع السفر'}</span>
        </span>
      </button>
      <button
        type="button"
        onClick={p.onToggleLanguage}
        className={`${chipClass(false)} w-full min-h-[44px]! min-w-0 flex items-center justify-center px-1.5! sm:px-2.5! text-[11px]! whitespace-nowrap overflow-hidden sun:border-hairline`}
        title="تبديل اللغة"
      >
        <span className="inline-flex items-center gap-1">
          <Globe strokeWidth={1.75} className="size-3.5 shrink-0" />
          {p.language === 'ar' ? <span lang="en" dir="ltr">English</span> : <span>العربية</span>}
        </span>
      </button>
    </div>
    {p.fastingDay && <FastingDayRow {...p.fastingDay} />}
    </div>
  </SettingsCard>
);
