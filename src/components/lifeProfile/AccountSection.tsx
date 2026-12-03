import React from 'react';
import { RefreshCw, UserRound } from 'lucide-react';
import { APP_VERSION } from '../../types/dayrhythm';
import type { UpdateCheckResult } from '../../services/updateCheckService';
import { CloudBackupSection } from './CloudBackupSection';
import { SettingsCard } from './SettingsCard';

export const AccountSection: React.FC<{
  calendarConnected: boolean;
  onSignOut?: () => void;
  googleDriveSynced: boolean;
  onSyncGoogleDriveNow?: () => Promise<boolean>;
  isSyncingGoogleDrive: boolean;
  onExportBackupJson?: () => void;
  onImportBackupJson?: (rawText: string) => Promise<{ ok: boolean; summaryAr: string }>;
  activeBrandLogo?: { titleAr: string; src: string; isDefault?: boolean } | null;
  onOpenLogoPicker?: () => void;
  onCheckAppUpdates?: () => void;
  isCheckingUpdates?: boolean;
  availableUpdate?: UpdateCheckResult | null;
}> = ({
  calendarConnected,
  onSignOut,
  googleDriveSynced,
  onSyncGoogleDriveNow,
  isSyncingGoogleDrive,
  onExportBackupJson,
  onImportBackupJson,
  activeBrandLogo,
  onOpenLogoPicker,
  onCheckAppUpdates,
  isCheckingUpdates = false,
  availableUpdate = null,
}) => (
  <SettingsCard title="الحساب والنسخ والتحديث" Icon={UserRound}>
    {calendarConnected && onSignOut && (
      <button
        type="button"
        onClick={onSignOut}
        className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
      >
        فصل حساب Google
      </button>
    )}

    <CloudBackupSection
      calendarConnected={calendarConnected}
      googleDriveSynced={googleDriveSynced}
      onSyncGoogleDriveNow={onSyncGoogleDriveNow}
      isSyncingGoogleDrive={isSyncingGoogleDrive}
      onExportBackupJson={onExportBackupJson}
      onImportBackupJson={onImportBackupJson}
    />

    {onOpenLogoPicker && (
      <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          {activeBrandLogo?.src && (
            <img
              src={activeBrandLogo.src}
              alt={activeBrandLogo.titleAr}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover border border-white/15 shrink-0"
            />
          )}
          <div className="min-w-0">
            <div className="font-semibold text-white">شعار البرنامج: {activeBrandLogo?.titleAr ?? 'أفق الشروق الزجاجي'}</div>
            <p className="text-xs text-zinc-400">الشعار الافتراضي «أفق الشروق الزجاجي»، ويمكنك التبديل لبقية التصميمات بأي وقت من هنا.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenLogoPicker}
          className="px-3.5 py-1.5 rounded-xl border border-white/15 bg-white/[0.04] text-zinc-200 text-xs font-semibold hover:border-[#7FFFD4]/50 hover:text-[var(--dr-aqua)] cursor-pointer whitespace-nowrap"
        >
          تغيير اللوجو
        </button>
      </div>
    )}

    <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
      {onCheckAppUpdates && (
        <button
          type="button"
          onClick={onCheckAppUpdates}
          disabled={isCheckingUpdates}
          className="min-h-[44px] px-3 py-2 rounded-xl border border-white/[0.06] bg-[var(--bg-surface)] text-zinc-300 hover:text-[var(--dr-aqua)] hover:border-[#7FFFD4]/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw strokeWidth={1.75} className={`w-4 h-4 ${isCheckingUpdates ? 'animate-spin' : ''}`} />
          <span>
            {availableUpdate?.hasUpdate ? `يتوفر إصدار ${availableUpdate.latestVersion}` : 'فحص التحديثات'}
          </span>
        </button>
      )}
      <span className="font-mono-tabular text-zinc-500/70 select-none px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06]">
        {APP_VERSION}
      </span>
    </div>
  </SettingsCard>
);
