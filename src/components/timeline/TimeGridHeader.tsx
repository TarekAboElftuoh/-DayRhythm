import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';

interface TimeGridHeaderProps {
  language: AppLanguage;
  showBackgroundEvents?: boolean;
  backgroundCount?: number;
  onToggleBackgroundEvents?: () => void;
}

export const TimeGridHeader: React.FC<TimeGridHeaderProps> = ({
  language,
}) => (
  <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#7FFFD4]/15 bg-[#000000] px-3.5 py-2.5 text-xs">
    <span className="font-semibold text-zinc-200">
      {language === 'ar' ? 'المخطط الزمني (٢٤ ساعة)' : '24h Time Grid'}
    </span>
  </header>
);
