import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';

interface TimeGridHeaderProps {
  language: AppLanguage;
  showBackgroundEvents: boolean;
  backgroundCount: number;
  onToggleBackgroundEvents: () => void;
}

export const TimeGridHeader: React.FC<TimeGridHeaderProps> = ({
  language,
  showBackgroundEvents,
  backgroundCount,
  onToggleBackgroundEvents,
}) => (
  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#7FFFD4]/15 bg-[#000000] px-3.5 py-2.5 text-xs">
    <span className="font-semibold text-zinc-200">
      {language === 'ar' ? 'المخطط الزمني (٢٤ ساعة)' : '24h Time Grid'}
    </span>
    <div className="flex flex-wrap items-center gap-3 text-zinc-400">
      <button
        type="button"
        aria-pressed={showBackgroundEvents}
        onClick={onToggleBackgroundEvents}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 max-sm:min-h-[44px] text-xs font-medium transition-colors cursor-pointer ${
          showBackgroundEvents
            ? 'border-[#7FFFD4]/50 bg-[#7FFFD4]/15 text-[var(--dr-aqua)]'
            : 'border-white/15 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
        }`}
      >
        <span>{language === 'ar' ? 'إظهار مواعيد النظام المخفية' : 'System items'}</span>
        {backgroundCount > 0 && (
          <span className="font-mono-tabular opacity-80">· {backgroundCount}</span>
        )}
      </button>
    </div>
  </header>
);
