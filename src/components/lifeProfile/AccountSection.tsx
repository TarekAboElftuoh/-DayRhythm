import React, { useState } from 'react';
import { LogIn, LogOut, UserRound } from 'lucide-react';
import { APP_VERSION } from '../../types/dayrhythm';
import { signInWithGoogleCalendar } from '../../services/googleCalendarAuth';
import { CloudBackupSection } from './CloudBackupSection';
import { SettingsCard } from './SettingsCard';
import { GlassButton } from '../ui/GlassButton';

export const AccountSection: React.FC<{
  calendarConnected: boolean;
  onSignIn?: () => Promise<void> | void;
  onSignOut?: () => void;
  googleDriveSynced: boolean;
  onSyncGoogleDriveNow?: () => Promise<boolean>;
  isSyncingGoogleDrive: boolean;
  onExportBackupJson?: () => void;
  onImportBackupJson?: (rawText: string) => Promise<{ ok: boolean; summaryAr: string }>;
}> = ({
  calendarConnected,
  onSignIn,
  onSignOut,
  googleDriveSynced,
  onSyncGoogleDriveNow,
  isSyncingGoogleDrive,
  onExportBackupJson,
  onImportBackupJson,
}) => {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  const handleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setSignInError(null);
    try {
      if (onSignIn) await onSignIn();
      else await signInWithGoogleCalendar();
    } catch (err: unknown) {
      setSignInError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول حالياً');
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <SettingsCard title="الحساب والنسخ" Icon={UserRound}>
      {calendarConnected ? (
        onSignOut && (
          <GlassButton
            variant="danger"
            size="md"
            onClick={onSignOut}
            className="w-full min-h-[44px]"
          >
            <LogOut strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>فصل حساب <bdi dir="ltr">Google</bdi></span>
          </GlassButton>
        )
      ) : (
        <div className="rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] p-3 space-y-2 text-start">
          <div className="space-y-1">
            <div className="font-semibold text-[var(--text-primary)]">ربط حساب <bdi dir="ltr">Google</bdi></div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              سجّل الدخول لمزامنة التقويم والمهام والنسخ الاحتياطي السحابي
            </p>
          </div>
          <GlassButton
            variant="primary"
            size="md"
            disabled={isSigningIn}
            onClick={() => void handleSignIn()}
            className="w-full min-h-[44px]"
          >
            <LogIn strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isSigningIn ? 'جارٍ تسجيل الدخول...' : <>تسجيل الدخول بحساب <bdi dir="ltr">Google</bdi></>}</span>
          </GlassButton>
          {signInError && (
            <p className="text-xs text-[var(--dr-danger)]" role="alert">{signInError}</p>
          )}
        </div>
      )}

      <CloudBackupSection
        calendarConnected={calendarConnected}
        googleDriveSynced={googleDriveSynced}
        onSyncGoogleDriveNow={onSyncGoogleDriveNow}
        isSyncingGoogleDrive={isSyncingGoogleDrive}
        onExportBackupJson={onExportBackupJson}
        onImportBackupJson={onImportBackupJson}
      />

      <div className="pt-3 border-t border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] flex items-center justify-end">
        <bdi
          dir="ltr"
          className="font-mono-tabular text-[var(--text-muted)] select-none px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)]"
        >
          {APP_VERSION}
        </bdi>
      </div>
    </SettingsCard>
  );
};
