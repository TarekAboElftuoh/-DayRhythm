import React from 'react';
import { CalendarDays, ListTodo, X } from 'lucide-react';
import { formatMinutes12h, getNowMinutesInTimeZone } from '../engines/prayer/formatting';
import { GlassButton } from '../components/ui/GlassButton';
import { isPermanentLinkAvailable } from '../services/googleOfflineAccess';
import type { AppControllerModel } from './useAppController';
import { TimeText } from '../components/ui/TimeText';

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
    return formatMinutes12h(getNowMinutesInTimeZone(activeTimeZone, d));
  })();
  const showOfflineBanner = Boolean(authUser && !needsAuth && googleLinkState === 'offline');
  const needsSessionReconnect = Boolean(
    authUser && !needsAuth && !isPermanentLinkAvailable() && (googleLinkState === 'unlinked' || googleLinkState === 'revoked')
  );
  const showRevokedBanner = Boolean(authUser && !needsAuth && googleLinkState === 'revoked') || needsSessionReconnect;
  const showLinkHintBanner = Boolean(authUser && !needsAuth && (googleLinkState === 'online' || googleLinkState === 'unlinked') && !permanentLinkActive && isPermanentLinkAvailable() && !permanentLinkHintDismissed);

  return (
    <>
      {showOfflineBanner && (
        <div className="max-w-[1380px] mx-auto px-[28px] sm:px-6 pt-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-[13px] text-[var(--text-muted)]">
            لا يوجد اتصال بالإنترنت
            {lastSyncTimeLabel && <> · آخر مزامنة <TimeText value={lastSyncTimeLabel} /></>}
          </div>
        </div>
      )}

      {(showRevokedBanner || showLinkHintBanner) && (
        <div className="max-w-[1380px] mx-auto px-[28px] sm:px-6 pt-3">
          <div
            className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] ${
              showRevokedBanner
                ? 'border-amber-400/35 bg-[color-mix(in_srgb,var(--color-amber-400)_6%,var(--bg-canvas))] sun:bg-amber-400/[0.06]'
                : 'border-[var(--dr-aqua)]/25 bg-[color-mix(in_srgb,var(--dr-aqua)_4%,var(--bg-canvas))] sun:bg-[var(--dr-aqua)]/[0.04]'
            }`}
          >
            <span className={showRevokedBanner ? 'text-[var(--dr-warning)] font-semibold' : 'text-[var(--text-muted)]'}>
              {showRevokedBanner
                ? <>توقف ربط <bdi dir="ltr">Google</bdi> ومزامنة التقويم والمهام</>
                : <>فعّل الربط الدائم مع <bdi dir="ltr">Google</bdi> لاستمرار المزامنة</>}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isPermanentLinkAvailable() && !permanentLinkActive && (
                <GlassButton
                  variant="primary"
                  onClick={() => void handleStartPermanentLink()}
                  disabled={isStartingPermanentLink}
                >
                  {isStartingPermanentLink ? 'جارٍ فتح صفحة الربط' : 'ربط دائم'}
                </GlassButton>
              )}
              {showRevokedBanner && (
                <GlassButton
                  onClick={() => void handleRefreshWorkspaceToken()}
                  disabled={isRefreshingWorkspaceToken}
                  className="border-amber-400/40 text-[var(--dr-warning)] font-semibold hover:bg-amber-400/10"
                >
                  {isRefreshingWorkspaceToken ? 'جارٍ التجديد' : needsSessionReconnect ? <>تجديد جلسة <bdi dir="ltr">Google</bdi></> : 'تجديد الربط'}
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
        <div className="max-w-[1380px] mx-auto px-[28px] sm:px-6 pt-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-muted)]">
            <span>
              {needsSessionReconnect
                ? <>تعديلات معلّقة بانتظار تجديد جلسة <bdi dir="ltr">Google</bdi> (<bdi dir="ltr">{queuedGoogleOpsCount}</bdi>)</>
                : <>بانتظار الاتصال لمزامنة التعديلات مع <bdi dir="ltr">Google</bdi> (<bdi dir="ltr">{queuedGoogleOpsCount}</bdi>)</>}
            </span>
            {needsSessionReconnect && (
              <GlassButton onClick={() => void handleRefreshWorkspaceToken()} disabled={isRefreshingWorkspaceToken}>
                {isRefreshingWorkspaceToken ? 'جارٍ التجديد' : <>تجديد جلسة <bdi dir="ltr">Google</bdi></>}
              </GlassButton>
            )}
          </div>
        </div>
      )}

      {failedGoogleOps.length > 0 && (
        <div className="max-w-[1380px] mx-auto px-[28px] sm:px-6 pt-3">
          <div className="rounded-xl border border-rose-400/35 bg-[color-mix(in_srgb,var(--color-rose-400)_6%,var(--bg-canvas))] sun:bg-rose-400/[0.06] px-4 py-3 text-[13px] text-[var(--dr-danger)] space-y-2">
            <div className="font-semibold">تعذرت مزامنة تعديلات <bdi dir="ltr">Google</bdi> (<bdi dir="ltr">{failedGoogleOps.length}</bdi>)</div>
            {failedGoogleOps.map((op) => (
              <div key={op.id} className="flex flex-wrap items-center justify-between gap-2 text-ink">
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
