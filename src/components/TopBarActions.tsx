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
  borderless?: boolean;
}> = ({
  language,
  quietMode,
  onSetQuietMode,
  onOpenSettings,
  hasUpdate,
  sunMode = false,
  onToggleSunMode,
  borderless = false,
}) => {
  const settingsLabel = language === 'ar' ? 'الإعدادات والثوابت' : 'Settings';
  const withUpdate = hasUpdate
    ? `${settingsLabel} · ${language === 'ar' ? 'يتوفر تحديث' : 'update available'}`
    : settingsLabel;
  const stroke = borderless ? 1.5 : 1.75;
  const iconBtnClass = borderless
    ? `relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
        sunMode
          ? 'text-[#4b4b55] hover:text-[#18181b] hover:bg-[rgba(0,0,0,0.05)]'
          : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
      }`
    : topBarIconClass();
  const meetingWrapClass = borderless
    ? `contents [&>div>button]:min-w-8 [&>div>button]:min-h-8 [&>div>button]:w-8 [&>div>button]:h-8 [&>div>button]:rounded-lg sm:[&>div>button]:min-w-8 sm:[&>div>button]:min-h-8 sm:[&>div>button]:w-8 sm:[&>div>button]:h-8 [&>div>button>svg]:[stroke-width:1.5] ${
        quietMode === 'normal'
          ? sunMode
            ? '[&>div>button]:text-[#4b4b55] [&>div>button:hover]:text-[#18181b] [&>div>button:hover]:bg-[rgba(0,0,0,0.05)]'
            : '[&>div>button:hover]:text-zinc-100 [&>div>button:hover]:bg-white/[0.06]'
          : ''
      }`
    : 'contents';

  return (
    <div className={borderless ? 'flex items-center gap-1 shrink-0' : 'flex items-center gap-1.5 sm:gap-2 shrink-0'}>
      <PWAInstallButton language={language} />
      <div className={meetingWrapClass}>
        <MeetingModeButton quietMode={quietMode} onSetQuietMode={onSetQuietMode} />
      </div>
      <button type="button" onClick={onOpenSettings} className={iconBtnClass} title={withUpdate} aria-label={withUpdate}>
        <SlidersHorizontal strokeWidth={stroke} className="w-4 h-4" />
        {hasUpdate && (
          <span
            aria-hidden="true"
            className={`absolute w-2 h-2 rounded-full bg-[var(--dr-aqua)] ring-2 ${
              borderless ? 'top-1.5 end-1.5 ring-[var(--chrome-bg)]' : 'top-2 end-2 ring-[var(--bg-surface)]'
            }`}
          />
        )}
      </button>
      {onToggleSunMode && (
        <button
          type="button"
          onClick={onToggleSunMode}
          className={iconBtnClass}
          title={sunMode ? 'الرجوع للوضع الليلي' : 'الوضع النهاري (للقراءة في النور)'}
          aria-label={sunMode ? 'الوضع الليلي' : 'الوضع النهاري'}
          aria-pressed={sunMode}
        >
          {sunMode ? <Moon strokeWidth={stroke} className="w-4 h-4" /> : <Sun strokeWidth={stroke} className="w-4 h-4" />}
        </button>
      )}
    </div>
  );
};
