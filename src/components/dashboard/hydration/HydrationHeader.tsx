import React from 'react';
import { Droplets } from 'lucide-react';
import { t } from '../../../engines/i18n';
import type { AppLanguage } from '../../../types/dayrhythm';

/** Title plus today's cups and ml. */
export const HydrationHeader: React.FC<{
  language: AppLanguage;
  isFastingToday: boolean;
  cupsLogged: number;
  targetCups: number;
  totalMl: number;
  targetMl: number;
}> = ({ language, isFastingToday, cupsLogged, targetCups, totalMl, targetMl }) => (
  <div className="flex items-baseline justify-between gap-2">
    <h2 className="text-base font-bold text-white flex items-center gap-2">
      <Droplets strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
      <span>{isFastingToday ? 'الماء · الصيام' : t(language, 'hydrationTitle')}</span>
    </h2>
    <div className="font-mono-tabular text-xs flex items-center gap-2">
      <span className="font-bold text-[var(--dr-aqua)]">
        {cupsLogged}/{targetCups}
      </span>
      <span className="text-zinc-500">·</span>
      <span className={cupsLogged >= targetCups && targetCups > 0 ? 'text-[var(--dr-success)] font-bold' : 'text-zinc-400'}>
        {totalMl} / {targetMl} مل
      </span>
    </div>
  </div>
);
