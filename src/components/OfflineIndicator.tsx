import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { AppLanguage } from '../types/dayrhythm';

interface OfflineIndicatorProps {
  language: AppLanguage;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ language }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 w-max max-w-[calc(100vw-1.5rem)] truncate left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl border border-amber-400/45 bg-black/95 px-4 py-2 text-xs font-semibold text-amber-200 shadow-2xl"
    >
      <WifiOff strokeWidth={1.75} className="w-4 h-4 text-amber-300 shrink-0" />
      <span className="min-w-0 truncate">
        {language === 'ar'
          ? 'أنت غير متصل — المواقيت والترطيب والعلاجات تعمل أوفلاين بالكامل'
          : 'Offline — Prayer times, hydration & meds continue working locally'}
      </span>
    </div>
  );
};
