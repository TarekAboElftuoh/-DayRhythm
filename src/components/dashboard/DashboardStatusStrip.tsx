import React from 'react';
import { BatteryCharging, Leaf } from 'lucide-react';
import type { DashboardController } from './useDashboardController';

/** Today-tab status: Quiet Day chip, Google sign-in, live phone charging. */
export const DashboardStatusStrip: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    calendarConnected, isLoggingIn, onGoogleSignIn, phoneBattery, phoneChargeLimitPct, onOpenLifeProfile, lowEnergyActive,
  } = d;
  // Stale reading (no update for 3 min: unplugged while offline, app killed) ≠ still charging.
  const charging =
    phoneBattery?.charging &&
    phoneBattery.levelPct < phoneBattery.chargeLimitPct &&
    Date.now() - phoneBattery.updatedAtMs < 3 * 60_000
      ? phoneBattery
      : null;

  return (
    <>
      {(lowEnergyActive || !calendarConnected) && (
        <div className="flex flex-wrap items-center gap-2">
          {lowEnergyActive && (
            <button
              type="button"
              onClick={onOpenLifeProfile}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-full border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/15 px-3 text-xs font-semibold text-[var(--dr-aqua)] cursor-pointer"
              title="يوم هادئ مفعّل — تقدر تنهيه من الإعدادات"
            >
              <Leaf strokeWidth={1.75} className="w-4 h-4" />
              <span>يوم هادئ</span>
            </button>
          )}
          {!calendarConnected && (
            <button
              type="button"
              onClick={() => {
                onGoogleSignIn().catch(() => {});
              }}
              disabled={isLoggingIn}
              className="min-h-[44px] sm:min-h-[38px] flex items-center gap-2 rounded-xl border border-[#747775] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] hover:bg-zinc-100 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{isLoggingIn ? 'جارٍ الاتصال...' : 'تسجيل الدخول بحساب Google'}</span>
            </button>
          )}
        </div>
      )}

      {charging && (
        <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-active)] bg-[var(--bg-card)] px-4 py-2.5 text-xs">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--dr-aqua)]/30 bg-[var(--dr-aqua)]/10 text-[var(--dr-aqua)] shrink-0">
              <BatteryCharging strokeWidth={1.75} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-zinc-100">{charging.deviceLabel || 'الهاتف'} على الشاحن</span>
                <span className="font-mono-tabular font-bold text-[var(--dr-aqua)]">{charging.levelPct}%</span>
                {typeof charging.chargeTimeRemainingMin === 'number' && charging.chargeTimeRemainingMin > 0 && (
                  <span className="font-mono-tabular text-zinc-300">
                    · متبقي{' '}
                    {charging.chargeTimeRemainingMin >= 60
                      ? `~${Math.floor(charging.chargeTimeRemainingMin / 60)} س ${charging.chargeTimeRemainingMin % 60} د`
                      : `~${charging.chargeTimeRemainingMin} دقيقة`}
                  </span>
                )}
              </div>
              <div className="mt-1.5 h-1.5 w-48 max-w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500 bg-[var(--dr-aqua)]"
                  style={{ width: `${Math.min(100, Math.max(0, charging.levelPct))}%` }}
                />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 text-xs text-zinc-400">
            <span className="font-mono-tabular">الحد: {phoneChargeLimitPct}%</span>
          </div>
        </div>
      )}
    </>
  );
};
