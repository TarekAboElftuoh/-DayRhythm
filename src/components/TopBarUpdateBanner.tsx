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
    className="rounded-xl border border-[var(--dr-aqua)]/30 bg-[var(--bg-surface)] px-3.5 py-2.5 motion-safe:starting:opacity-0 motion-safe:transition-opacity motion-safe:duration-200"
  >
    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
      <div className="flex items-center gap-2 min-w-0">
        <span className="px-2 py-0.5 rounded-full bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/30 font-mono-tabular text-[13px] font-bold text-[var(--dr-aqua)] shrink-0">
          <bdi dir="ltr">{availableUpdate.latestVersion}</bdi>
        </span>
        <span className="text-ink truncate">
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
            className="dr-press glass-btn glass-btn--primary min-h-[44px] px-3 py-1.5 rounded-xl font-semibold inline-flex items-center gap-1.5"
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
            className="dr-press glass-btn glass-btn--primary min-h-[44px] px-3 py-1.5 rounded-xl font-semibold inline-flex md:hidden items-center gap-1.5"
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
            className={`dr-press glass-btn glass-btn--primary min-h-[44px] px-3 py-1.5 rounded-xl font-semibold items-center gap-1.5 ${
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
            className="min-w-[44px] min-h-[44px] rounded-xl text-[var(--text-muted)] hover:text-ink hover:bg-ink/6 flex items-center justify-center dr-press dr-press--chip cursor-pointer"
          >
            <X strokeWidth={1.75} className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  </div>
);
