import React from 'react';
import { CalendarDays, ListTodo, X } from 'lucide-react';
import { formatTime24To12h } from '../engines/prayer/formatting';
import { GlassButton } from '../components/ui/GlassButton';
import { isPermanentLinkAvailable } from '../services/googleOfflineAccess';
import type { AppControllerModel } from './useAppController';

export const AppShellBanners: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    activeTimeZone, authUser, needsAuth, googleLinkState, googleLastSyncedIso, gmailLastSyncedIso,
    permanentLinkActive, permanentLinkHintDismissed, isStartingPermanentLink, handleStartPermanentLink,
    handleRefreshWorkspaceToken, isRefreshingWorkspaceToken, setPermanentLinkHintDismissed,
    queuedGoogleOpsCount, failedGoogleOps, dismissFailedGoogleOp, retryFailedGoogleOp,
  } = a;
  const lastSyncTime24 = (() => {
    const iso = googleLastSyncedIso || gmailLastSyncedIso;
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: activeTimeZone }).format(d);
    } catch {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  })();
  const lastSyncTimeLabel = formatTime24To12h(lastSyncTime24, 'ar');
  const showOfflineBanner = Boolean(authUser && !needsAuth && googleLinkState === 'offline');
  const showRevokedBanner = Boolean(authUser && !needsAuth && googleLinkState === 'revoked');
  const showLinkHintBanner = Boolean(authUser && !needsAuth && googleLinkState === 'online' && !permanentLinkActive && isPermanentLinkAvailable() && !permanentLinkHintDismissed);

  return (
    <>
      {showOfflineBanner && (
        <div className="max-w-[1380px] mx-auto px-7 sm:px-6 pt-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs text-[var(--text-muted)]">
            لا يوجد اتصال بالإنترنت
            {lastSyncTimeLabel && <> · آخر مزامنة <bdi dir="ltr">{lastSyncTimeLabel}</bdi></>}
          </div>
        </div>
      )}

      {(showRevokedBanner || showLinkHintBanner) && (
        <div className="max-w-[1380px] mx-auto px-7 sm:px-6 pt-3">
          <div
            className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              showRevokedBanner
                ? 'border-amber-400/35 bg-amber-400/[0.06]'
                : 'border-[var(--dr-aqua)]/25 bg-[var(--dr-aqua)]/[0.04]'
            }`}
          >
            <span className={showRevokedBanner ? 'text-[var(--dr-warning)] font-semibold' : 'text-[var(--text-muted)]'}>
              {showRevokedBanner
                ? 'انتهى ربط حساب Google وتوقفت مزامنة التقويم والمهام'
                : 'فعّل الربط الدائم مع Google لاستمرار المزامنة'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isPermanentLinkAvailable() && !permanentLinkActive && (
                <GlassButton
                  variant="primary"
                  onClick={() => void handleStartPermanentLink()}
                  disabled={isStartingPermanentLink}
                >
                  {isStartingPermanentLink ? 'جارٍ الانتقال إلى Google…' : 'ربط دائم'}
                </GlassButton>
              )}
              {showRevokedBanner && (
                <GlassButton
                  onClick={() => void handleRefreshWorkspaceToken()}
                  disabled={isRefreshingWorkspaceToken}
                  className="border-amber-400/40 text-[var(--dr-warning)] font-semibold hover:bg-amber-400/10"
                >
                  {isRefreshingWorkspaceToken ? 'جارٍ التجديد…' : 'تجديد الربط'}
                </GlassButton>
              )}
              {!showRevokedBanner && (
                <GlassButton
                  variant="ghost"
                  onClick={() => {
                    setPermanentLinkHintDismissed(true);
                    try {
                      localStorage.setItem('dayrhythm_permanent_link_hint_dismissed_v1', '1');
                    } catch {
                      // ignore
                    }
                  }}
                  aria-label="إخفاء"
                  className="min-w-[44px]"
                >
                  <X size={16} aria-hidden="true" />
                </GlassButton>
              )}
            </div>
          </div>
        </div>
      )}

      {queuedGoogleOpsCount > 0 && (
        <div className="max-w-[1380px] mx-auto px-7 sm:px-6 pt-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs text-[var(--text-muted)]">
            بانتظار الاتصال لمزامنة التعديلات مع Google (<bdi dir="ltr">{queuedGoogleOpsCount}</bdi>)
          </div>
        </div>
      )}

      {failedGoogleOps.length > 0 && (
        <div className="max-w-[1380px] mx-auto px-7 sm:px-6 pt-3">
          <div className="rounded-xl border border-rose-400/35 bg-rose-400/[0.06] px-4 py-2.5 text-xs text-[var(--dr-danger)] space-y-1.5">
            <div className="font-semibold">تعذرت مزامنة تعديلات Google (<bdi dir="ltr">{failedGoogleOps.length}</bdi>)</div>
            {failedGoogleOps.map((op) => (
              <div key={op.id} className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-primary)]">
                <div className="flex min-w-0 items-start gap-2">
                  {op.kind === 'calendar' ? <CalendarDays size={16} aria-hidden="true" /> : <ListTodo size={16} aria-hidden="true" />}
                  <span className="min-w-0 break-words">
                    {op.actions.map((act) => act.title).filter(Boolean).join('، ') || 'تعديل'} (<bdi dir="ltr">{op.status}</bdi>) · <bdi>{op.errorMessage}</bdi>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <GlassButton variant="ghost" onClick={() => retryFailedGoogleOp(op.id)} className="underline">
                    إعادة المحاولة
                  </GlassButton>
                  <GlassButton variant="ghost" onClick={() => dismissFailedGoogleOp(op.id)} className="min-w-[44px] text-[var(--dr-danger)]" aria-label="إغلاق">
                    <X size={16} aria-hidden="true" />
                  </GlassButton>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
