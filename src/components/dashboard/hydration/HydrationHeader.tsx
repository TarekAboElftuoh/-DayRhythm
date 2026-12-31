import React from 'react';
import { Droplets } from 'lucide-react';
import { t } from '../../../engines/i18n';
import type { AppLanguage } from '../../../types/dayrhythm';
import { GlassCounter } from '../../ui/GlassCounter';

/** Title plus today's cups and ml. */
export const HydrationHeader: React.FC<{
  language: AppLanguage;
  isFastingToday: boolean;
  cupsLogged: number;
  targetCups: number;
  totalMl: number;
  targetMl: number;
}> = ({ language, isFastingToday, cupsLogged, targetCups, totalMl, targetMl }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <h2 className="dr-phone-title text-base font-semibold text-[var(--text-primary)] flex items-center gap-2">
      <Droplets strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
      <span>{isFastingToday ? (language === 'en' ? 'Water · fasting' : 'الماء · الصيام') : t(language, 'hydrationTitle')}</span>
    </h2>
    <div className="font-mono-tabular text-[13px] flex items-center gap-2">
      <span className="font-bold text-[var(--dr-aqua)]">
        <GlassCounter text={`${cupsLogged}/${targetCups}`} />
      </span>
      <span className="text-[var(--text-muted)]">·</span>
      <span className={cupsLogged >= targetCups && targetCups > 0 ? 'text-[var(--dr-success)] font-bold' : 'text-[var(--text-muted)]'}>
        <bdi dir="ltr">{totalMl} / {targetMl}</bdi> {language === 'en' ? 'ml' : 'مل'}
      </span>
    </div>
  </div>
);
