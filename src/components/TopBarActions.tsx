import React from 'react';
import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import type { AppLanguage, QuietModeType } from '../types/dayrhythm';
import { PWAInstallButton } from './PWAInstallButton';
import { MeetingModeButton } from './MeetingModeButton';
import { topBarIconClass } from './topBarStyles';

/** Install, then icon-only Meeting, Settings and Theme. */
export const TopBarActions: React.FC<{
  language: AppLanguage;
  quietMode: QuietModeType;
  onSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
  onOpenSettings: () => void;
  hasUpdate: boolean;
  sunMode?: boolean;
  onToggleSunMode?: () => void;
}> = ({ language, quietMode, onSetQuietMode, onOpenSettings, hasUpdate, sunMode = false, onToggleSunMode }) => {
  const settingsLabel = language === 'ar' ? 'الإعدادات والثوابت' : 'Settings';
  const withUpdate = hasUpdate
    ? `${settingsLabel} · ${language === 'ar' ? 'يتوفر تحديث' : 'update available'}`
    : settingsLabel;

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <PWAInstallButton language={language} />
      <MeetingModeButton quietMode={quietMode} onSetQuietMode={onSetQuietMode} />
      <button type="button" onClick={onOpenSettings} className={topBarIconClass()} title={withUpdate} aria-label={withUpdate}>
        <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4" />
        {hasUpdate && (
          <span
            aria-hidden="true"
            className="absolute top-2 end-2 w-2 h-2 rounded-full bg-[var(--dr-aqua)] ring-2 ring-[var(--bg-surface)]"
          />
        )}
      </button>
      {onToggleSunMode && (
        <button
          type="button"
          onClick={onToggleSunMode}
          className={topBarIconClass()}
          title={sunMode ? 'الرجوع للوضع الليلي' : 'الوضع النهاري (للقراءة في النور)'}
          aria-label={sunMode ? 'الوضع الليلي' : 'الوضع النهاري'}
          aria-pressed={sunMode}
        >
          {sunMode ? <Moon strokeWidth={1.75} className="w-4 h-4" /> : <Sun strokeWidth={1.75} className="w-4 h-4" />}
        </button>
      )}
    </div>
  );
};
