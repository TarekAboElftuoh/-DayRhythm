import React from 'react';
import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import type { AppLanguage, QuietModeType } from '../types/dayrhythm';
import { PWAInstallButton } from './PWAInstallButton';
import { MeetingModeButton } from './MeetingModeButton';
import { topBarIconClass } from './topBarStyles';
import { GlassButtonGroup } from './ui/GlassButtonGroup';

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
    ? `relative size-11 rounded-lg flex items-center justify-center dr-press dr-press--chip cursor-pointer shrink-0 ${
        sunMode
          ? 'text-[#4b4b55] hover:text-[#18181b] hover:bg-veil/5'
          : 'text-zinc-400 hover:text-zinc-100 hover:bg-ink/6'
      }`
    : topBarIconClass();
  const meetingWrapClass = borderless
    ? `contents [&>div>button]:size-11 [&>div>button]:rounded-lg [&>div>button>svg]:[stroke-width:1.5] ${
        quietMode === 'normal'
          ? sunMode
            ? '[&>div>button]:text-[#4b4b55] [&>div>button]:hover:text-[#18181b] [&>div>button]:hover:bg-veil/5'
            : '[&>div>button]:hover:text-zinc-100 [&>div>button]:hover:bg-ink/6'
          : ''
      }`
    : 'contents';

  return (
    <GlassButtonGroup
      label={language === 'ar' ? 'أدوات الشريط العلوي' : 'Top bar tools'}
      className={borderless ? 'gap-1 shrink-0' : 'gap-1.5 sm:gap-2 shrink-0'}
    >
      {!borderless && (
        <div className="contents max-lg:[&>button]:size-11 max-lg:[&>button]:justify-center max-lg:[&>button>span]:sr-only">
          <PWAInstallButton language={language} />
        </div>
      )}
      <div className={meetingWrapClass}>
        <MeetingModeButton quietMode={quietMode} onSetQuietMode={onSetQuietMode} />
      </div>
      <button type="button" onClick={onOpenSettings} className={iconBtnClass} title={withUpdate} aria-label={withUpdate}>
        <SlidersHorizontal strokeWidth={stroke} className="w-4 h-4" />
        {hasUpdate && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute end-2 top-2 size-2 rounded-full bg-[var(--dr-aqua)] ring-2 ${
              borderless ? 'ring-[var(--chrome-bg)]' : 'ring-[var(--bg-surface)]'
            }`}
          />
        )}
      </button>
      {onToggleSunMode && (
        <button
          type="button"
          onClick={onToggleSunMode}
          className={iconBtnClass}
          title={sunMode ? 'العودة إلى الوضع الليلي' : 'الوضع النهاري'}
          aria-label={sunMode ? 'الوضع الليلي' : 'الوضع النهاري'}
          aria-pressed={sunMode}
        >
          {sunMode ? <Moon strokeWidth={stroke} className="w-4 h-4" /> : <Sun strokeWidth={stroke} className="w-4 h-4" />}
        </button>
      )}
    </GlassButtonGroup>
  );
};
