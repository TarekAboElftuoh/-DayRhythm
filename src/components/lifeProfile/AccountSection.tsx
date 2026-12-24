import React, { useState } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { LogIn, LogOut, RefreshCw } from 'lucide-react';
import { APP_VERSION } from '../../types/dayrhythm';
import { getCalendarAccessToken, signInWithGoogleCalendar } from '../../services/googleCalendarAuth';
import { isPermanentLinkAvailable } from '../../services/googleOfflineAccess';
import { readGoogleOfflineQueue } from '../../utils/appHelpers/googleActions';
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
  onExportBackupJson?: () => boolean | Promise<boolean> | void;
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
  const reducedMotion = useReducedMotion();

  const handleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setSignInError(null);
    const fallbackError = calendarConnected
      ? 'تعذر تجديد جلسة Google حالياً — حاول مرة أخرى.'
      : 'تعذر تسجيل الدخول حالياً';
    try {
      if (onSignIn) {
        await onSignIn();
        if (calendarConnected && !isPermanentLinkAvailable() && !getCalendarAccessToken()) {
          setSignInError(fallbackError);
        }
      } else {
        const res = await signInWithGoogleCalendar();
        if (res && typeof window !== 'undefined') {
          window.dispatchEvent(new Event('dayrhythm:google-token-refreshed'));
        } else if (!res) {
          setSignInError(fallbackError);
        }
      }
    } catch (err: unknown) {
      setSignInError(err instanceof Error && err.message.trim() ? err.message : fallbackError);
    } finally {
      setIsSigningIn(false);
    }
  };

  const sessionExpired = calendarConnected && !isPermanentLinkAvailable() && !getCalendarAccessToken();
  const pendingCount = calendarConnected ? readGoogleOfflineQueue().length : 0;
  const errorNotice = (
    <AnimatePresence initial={false}>
      {signInError && (
        <m.p
          key="account-signin-error"
          initial={reducedMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={{ duration: reducedMotion ? 0 : 0.16, ease: 'easeOut' }}
          className="dr-phone-meta text-xs text-[var(--dr-danger)] text-start leading-relaxed"
          role="alert"
        >
          {signInError}
        </m.p>
      )}
    </AnimatePresence>
  );

  return (
    <SettingsCard title="الحساب والنسخ" topic="account">
      {calendarConnected ? (
        <div className="space-y-2">
          {sessionExpired && (
            <GlassButton
              size="md"
              disabled={isSigningIn}
              onClick={() => void handleSignIn()}
              className="w-full min-h-[44px]"
            >
              <RefreshCw strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{isSigningIn ? 'جارٍ المزامنة...' : <>مزامنة تقويم <bdi dir="ltr">Google</bdi></>}</span>
            </GlassButton>
          )}
          {errorNotice}
          {pendingCount > 0 && (
            <p className="dr-phone-meta text-xs text-[var(--dr-warning)] text-start">
              يوجد <bdi dir="ltr">{pendingCount}</bdi> تعديلات لم تُزامن بعد — زامنها قبل فصل الحساب لتفادي فقدها.
            </p>
          )}
          {onSignOut && (
            <GlassButton
              variant="danger"
              size="md"
              onClick={onSignOut}
              className="w-full min-h-[44px]"
            >
              <LogOut strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>فصل حساب <bdi dir="ltr">Google</bdi></span>
            </GlassButton>
          )}
        </div>
      ) : (
        <div className="space-y-2 text-start">
          <div className="space-y-1">
            <div className="dr-phone-body font-semibold text-ink">ربط حساب <bdi dir="ltr">Google</bdi></div>
            <p className="dr-phone-meta text-xs text-[var(--text-muted)] leading-relaxed">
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
          {errorNotice}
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

      <div className="pt-3 border-t border-hairline flex items-center justify-end">
        <bdi
          dir="ltr"
          className="font-mono-tabular text-[var(--text-muted)] select-none px-2 py-1 rounded bg-[var(--bg-surface)] border border-hairline"
        >
          {APP_VERSION}
        </bdi>
      </div>
    </SettingsCard>
  );
};
