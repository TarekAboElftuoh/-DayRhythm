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
    <h2 className="dr-phone-title text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
      <Droplets strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
      <span>{isFastingToday ? (language === 'en' ? 'Water · fasting' : 'الماء · الصيام') : t(language, 'hydrationTitle')}</span>
      <GlassCounter text={`${cupsLogged}/${targetCups}`} className="text-[13px] font-medium text-[var(--text-muted)]" />
    </h2>
    <div className="font-mono-tabular text-[13px] font-medium">
      <span className={cupsLogged >= targetCups && targetCups > 0 ? 'font-bold text-[var(--dr-ink-on-wash)]' : 'text-[var(--dr-ink-soft)]'}>
        <bdi dir="ltr">{totalMl} / {targetMl}</bdi> {language === 'en' ? 'ml' : 'مل'}
      </span>
    </div>
  </div>
);
