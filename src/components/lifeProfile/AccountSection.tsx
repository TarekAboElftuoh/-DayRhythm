import React from 'react';
import { UserRound } from 'lucide-react';
import { APP_VERSION } from '../../types/dayrhythm';
import { CloudBackupSection } from './CloudBackupSection';
import { SettingsCard } from './SettingsCard';
import { GlassButton } from '../ui/GlassButton';

export const AccountSection: React.FC<{
  calendarConnected: boolean;
  onSignOut?: () => void;
  googleDriveSynced: boolean;
  onSyncGoogleDriveNow?: () => Promise<boolean>;
  isSyncingGoogleDrive: boolean;
  onExportBackupJson?: () => void;
  onImportBackupJson?: (rawText: string) => Promise<{ ok: boolean; summaryAr: string }>;
}> = ({
  calendarConnected,
  onSignOut,
  googleDriveSynced,
  onSyncGoogleDriveNow,
  isSyncingGoogleDrive,
  onExportBackupJson,
  onImportBackupJson,
}) => (
  <SettingsCard title="الحساب والنسخ" Icon={UserRound}>
    {calendarConnected && onSignOut && (
      <GlassButton
        variant="danger"
        size="sm"
        onClick={onSignOut}
        className="sm:min-h-[36px]"
      >
        فصل حساب Google
      </GlassButton>
    )}

    <CloudBackupSection
      calendarConnected={calendarConnected}
      googleDriveSynced={googleDriveSynced}
      onSyncGoogleDriveNow={onSyncGoogleDriveNow}
      isSyncingGoogleDrive={isSyncingGoogleDrive}
      onExportBackupJson={onExportBackupJson}
      onImportBackupJson={onImportBackupJson}
    />

    <div className="pt-3 border-t border-[var(--border-locked)] flex items-center justify-end">
      <bdi
        dir="ltr"
        className="font-mono-tabular text-zinc-500/80 select-none px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-locked)]"
      >
        {APP_VERSION}
      </bdi>
    </div>
  </SettingsCard>
);
