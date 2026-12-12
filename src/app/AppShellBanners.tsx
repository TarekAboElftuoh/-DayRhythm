import React from 'react';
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
  const lastSyncTimeLabel = (() => {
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
  const showOfflineBanner = Boolean(authUser && !needsAuth && googleLinkState === 'offline');
  const showRevokedBanner = Boolean(authUser && !needsAuth && googleLinkState === 'revoked');
  const showLinkHintBanner = Boolean(authUser && !needsAuth && googleLinkState === 'online' && !permanentLinkActive && isPermanentLinkAvailable() && !permanentLinkHintDismissed);

  return (
    <>
      {showOfflineBanner && (
        <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-zinc-300">
            بدون نت — بيانات آخر مزامنة <bdi dir="ltr">{lastSyncTimeLabel || '--:--'}</bdi>
          </div>
        </div>
      )}

      {(showRevokedBanner || showLinkHintBanner) && (
        <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
          <div
            className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              showRevokedBanner
                ? 'border-amber-400/35 bg-amber-400/[0.06]'
                : 'border-[var(--dr-aqua)]/25 bg-[var(--dr-aqua)]/[0.04]'
            }`}
          >
            <span className={showRevokedBanner ? 'text-amber-200 font-semibold' : 'text-zinc-300'}>
              {showRevokedBanner
                ? 'ربط Google انتهى — التقويم والمهام مش بيتحدّثوا دلوقتي.'
                : 'فعّل الربط الدائم مع Google علشان الربط ميقعش كل ساعة.'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isPermanentLinkAvailable() && !permanentLinkActive && (
                <GlassButton
                  variant="primary"
                  onClick={() => void handleStartPermanentLink()}
                  disabled={isStartingPermanentLink}
                >
                  {isStartingPermanentLink ? 'جارٍ التحويل لـ Google…' : 'ربط دائم'}
                </GlassButton>
              )}
              {showRevokedBanner && (
                <GlassButton
                  onClick={() => void handleRefreshWorkspaceToken()}
                  disabled={isRefreshingWorkspaceToken}
                  className="border-amber-400/40 text-amber-200 font-semibold hover:bg-amber-400/10"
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
                  ✕
                </GlassButton>
              )}
            </div>
          </div>
        </div>
      )}

      {queuedGoogleOpsCount > 0 && (
        <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-zinc-300">
            <bdi dir="ltr">{queuedGoogleOpsCount}</bdi> تعديل مستني النت — هيتنفذوا في Google لوحدهم أول ما الاتصال يرجع.
          </div>
        </div>
      )}

      {failedGoogleOps.length > 0 && (
        <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
          <div className="rounded-xl border border-rose-400/35 bg-rose-400/[0.06] px-4 py-2.5 text-xs text-rose-200 space-y-1.5">
            <div className="font-semibold">تعذر تنفيذ <bdi dir="ltr">{failedGoogleOps.length}</bdi> تعديل في Google:</div>
            {failedGoogleOps.map((op) => (
              <div key={op.id} className="flex flex-wrap items-center justify-between gap-2 text-rose-100/90">
                <span>
                  {op.kind === 'calendar' ? '📅' : '☑️'}{' '}
                  {op.actions.map((act) => act.title).filter(Boolean).join('، ') || 'تعديل'} (<bdi dir="ltr">{op.status}</bdi>) — {op.errorMessage}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <GlassButton variant="ghost" onClick={() => retryFailedGoogleOp(op.id)} className="underline">
                    إعادة المحاولة
                  </GlassButton>
                  <GlassButton variant="ghost" onClick={() => dismissFailedGoogleOp(op.id)} className="min-w-[44px] text-rose-300" aria-label="إغلاق">
                    ✕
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
