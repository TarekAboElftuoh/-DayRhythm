import React from 'react';
import { CalendarDays, ListTodo, RefreshCw, X } from 'lucide-react';
import { formatMinutes12h, getNowMinutesInTimeZone } from '../engines/prayer/formatting';
import { GlassButton } from '../components/ui/GlassButton';
import type { AppControllerModel } from './useAppController';
import { TimeText } from '../components/ui/TimeText';

export const AppShellBanners: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    activeTimeZone, authUser, needsAuth, googleLinkState, googleLastSyncedIso, gmailLastSyncedIso,
    queuedGoogleOpsCount, isFlushingGoogleOps, isRefreshingWorkspaceToken, pendingQueueError,
    handleSyncPendingGoogleOps, failedGoogleOps, dismissFailedGoogleOp, retryFailedGoogleOp,
  } = a;
  const syncingQueue = isFlushingGoogleOps || isRefreshingWorkspaceToken;
  const lastSyncTimeLabel = (() => {
    const iso = googleLastSyncedIso || gmailLastSyncedIso;
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return formatMinutes12h(getNowMinutesInTimeZone(activeTimeZone, d));
  })();
  const showOfflineBanner = Boolean(authUser && !needsAuth && googleLinkState === 'offline');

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

      {queuedGoogleOpsCount > 0 && (
        <div className="max-w-[1380px] mx-auto px-[28px] sm:px-6 pt-3">
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={syncingQueue}
              onClick={() => void handleSyncPendingGoogleOps()}
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-[13px] text-[var(--text-muted)] flex items-center justify-between gap-2 text-start transition-colors hover:border-[var(--border-strong)] disabled:opacity-70"
            >
              <span className="min-w-0">
                تعديلات محفوظة لم تُزامن بعد مع <bdi dir="ltr">Google</bdi> (<bdi dir="ltr">{queuedGoogleOpsCount}</bdi>)
              </span>
              <span className="shrink-0 inline-flex items-center gap-1.5 font-semibold text-ink">
                <RefreshCw
                  size={15}
                  aria-hidden="true"
                  className={syncingQueue ? 'motion-safe:animate-spin' : undefined}
                />
                <span>{syncingQueue ? 'جارٍ المزامنة...' : 'مزامنة الآن'}</span>
              </span>
            </button>
            {pendingQueueError && (
              <p role="status" className="px-1 text-[12px] text-[var(--dr-warning)]">
                {pendingQueueError}
              </p>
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
