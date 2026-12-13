import React from 'react';
import { Download, X } from 'lucide-react';
import type { AppLanguage } from '../types/dayrhythm';
import type { UpdateCheckResult } from '../services/updateCheckService';

export const TopBarUpdateBanner: React.FC<{
  language: AppLanguage;
  availableUpdate: UpdateCheckResult;
  isMobileEnv: boolean;
  onDismissUpdate?: () => void;
}> = ({ language, availableUpdate, isMobileEnv, onDismissUpdate }) => (
  <div
    data-update-banner
    dir={language === 'ar' ? 'rtl' : 'ltr'}
    className="border-b border-[var(--dr-aqua)]/25 bg-well"
  >
    <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-2 px-3 sm:px-6 py-1 sm:py-2 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <span className="px-2 py-0.5 rounded-full bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/30 font-mono-tabular text-xs font-bold text-[var(--dr-aqua)] shrink-0">
          <bdi dir="ltr">{availableUpdate.latestVersion}</bdi>
        </span>
        <span className="text-zinc-200 truncate">
          {language === 'ar'
            ? <><span className="sm:hidden">يتوفر تحديث</span><span className="max-sm:hidden">يتوفر تحديث لإيقاع اليوم (الإصدار الحالي <bdi dir="ltr">{availableUpdate.currentVersion}</bdi>)</span></>
            : `New DayRhythm release available (current ${availableUpdate.currentVersion})`}
        </span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {isMobileEnv && availableUpdate.apkUrl && (
          <a
            href={availableUpdate.downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="dr-press glass-btn glass-btn--primary min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-xl font-semibold inline-flex items-center gap-1.5"
          >
            <Download strokeWidth={1.75} className="w-4 h-4" />
            <span>{language === 'ar' ? 'تنزيل APK' : 'Download APK'}</span>
          </a>
        )}
        {!isMobileEnv && availableUpdate.exeUrl && availableUpdate.apkUrl && (
          <a
            href={availableUpdate.apkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="dr-press glass-btn glass-btn--primary min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-xl font-semibold inline-flex md:hidden items-center gap-1.5"
          >
            <Download strokeWidth={1.75} className="w-4 h-4" />
            <span>{language === 'ar' ? 'تنزيل APK' : 'Download APK'}</span>
          </a>
        )}
        {!isMobileEnv && (
          <a
            href={availableUpdate.downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`dr-press glass-btn glass-btn--primary min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-xl font-semibold items-center gap-1.5 ${
              availableUpdate.exeUrl ? 'hidden md:inline-flex' : 'inline-flex'
            }`}
          >
            <Download strokeWidth={1.75} className="w-4 h-4" />
            <span>
              {availableUpdate.exeUrl
                ? language === 'ar'
                  ? 'تنزيل EXE'
                  : 'Download EXE'
                : language === 'ar'
                  ? 'تنزيل التحديث'
                  : 'Download Update'}
            </span>
          </a>
        )}
        {onDismissUpdate && (
          <button
            type="button"
            onClick={onDismissUpdate}
            aria-label={language === 'ar' ? 'إغلاق إشعار التحديث' : 'Dismiss update notice'}
            className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] rounded-xl text-zinc-400 hover:text-ink hover:bg-ink/6 flex items-center justify-center dr-press dr-press--chip cursor-pointer"
          >
            <X strokeWidth={1.75} className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  </div>
);
