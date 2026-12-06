import React from 'react';
import { BatteryCharging, Thermometer, Zap } from 'lucide-react';
import type { DashboardController } from './useDashboardController';

/** Compact live phone charging card (slotted into ContextBar on desktop, full-width on mobile). */
export const ChargingStatusCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const { phoneBattery, phoneChargeLimitPct, phoneChargeAlertDismissed } = d;
  if (!phoneBattery?.charging) return null;

  const limitPct = Math.min(100, Math.max(50, Math.round(phoneChargeLimitPct)));
  const reachedLimit = phoneBattery.levelPct >= limitPct;
  if (reachedLimit && phoneChargeAlertDismissed) return null;

  const temperatureC = phoneBattery.temperatureC;
  const fastCharging = Boolean(phoneBattery.fastCharging);
  const thermalGuard =
    Boolean(phoneBattery.thermalGuard) || (typeof temperatureC === 'number' && temperatureC > 41);
  const levelPct = Math.min(100, Math.max(0, phoneBattery.levelPct));

  return (
    <div
      className={`w-full md:w-fit md:max-w-sm shrink-0 rounded-xl border bg-[var(--bg-card)] px-3.5 py-2 text-xs ${
        reachedLimit ? 'border-[#4ADE80]/45' : 'border-white/[0.15]'
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-xl border shrink-0 ${
            reachedLimit
              ? 'border-[#4ADE80]/40 bg-[#4ADE80]/15 text-[#4ADE80]'
              : 'border-[#7FFFD4]/30 bg-[#7FFFD4]/10 text-[#7FFFD4]'
          }`}
        >
          <BatteryCharging strokeWidth={1.75} className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="font-semibold text-[#eef1f4] truncate">
                {reachedLimit ? `اكتمل شحن ${phoneBattery.deviceLabel || 'الهاتف'}` : `${phoneBattery.deviceLabel || 'الهاتف'} على الشاحن`}
              </span>
              <span className={`font-mono-tabular font-bold ${reachedLimit ? 'text-[#4ADE80]' : 'text-[#7FFFD4]'}`}>
                {phoneBattery.levelPct}%
              </span>
              {fastCharging && !reachedLimit && (
                <span className="inline-flex items-center gap-0.5 rounded-md border border-[#7FFFD4]/40 bg-[#000000]/70 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold text-[#7FFFD4]">
                  <Zap strokeWidth={2} className="w-3 h-3 shrink-0" />
                  <span>100W</span>
                </span>
              )}
              {thermalGuard && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-md border border-[#eef1f4]/25 bg-[#000000]/70 px-1.5 py-0.5 text-[10px] font-mono-tabular font-medium text-[#eef1f4]/90"
                  title={typeof temperatureC === 'number' ? `${temperatureC}°C` : '> 41°C'}
                >
                  <Thermometer strokeWidth={1.75} className="w-3 h-3 shrink-0 text-[#7FFFD4]" />
                  <span dir="ltr">{typeof temperatureC === 'number' ? `${Math.round(temperatureC)}°C` : '> 41°C'}</span>
                </span>
              )}
              {!reachedLimit && typeof phoneBattery.chargeTimeRemainingMin === 'number' && phoneBattery.chargeTimeRemainingMin > 0 && (
                <span className="font-mono-tabular text-[#eef1f4]/75">
                  · متبقي{' '}
                  {phoneBattery.chargeTimeRemainingMin >= 60
                    ? `~${Math.floor(phoneBattery.chargeTimeRemainingMin / 60)} س ${phoneBattery.chargeTimeRemainingMin % 60} د`
                    : `~${phoneBattery.chargeTimeRemainingMin} د`}
                </span>
              )}
            </div>
            <span className="font-mono-tabular shrink-0 rounded-md border border-white/[0.15] bg-[#000000]/50 px-1.5 py-0.5 text-[11px] text-[#eef1f4]/80">
              الحد: {limitPct}%
            </span>
          </div>
          <div className="relative mt-1.5 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${reachedLimit ? 'bg-[#4ADE80]' : 'bg-[#7FFFD4]'}`}
              style={{ width: `${levelPct}%` }}
            />
            {limitPct < 100 && (
              <span
                aria-hidden="true"
                className="absolute top-0 bottom-0 w-0.5 bg-[#eef1f4]/70"
                style={{ insetInlineStart: `${limitPct}%` }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/** Today-tab status: Google sign-in and standalone thermal alert when not charging. */
export const DashboardStatusStrip: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    calendarConnected, isLoggingIn, onGoogleSignIn, phoneBattery, phoneChargeLimitPct, phoneChargeAlertDismissed,
  } = d;
  const isChargingVisible = Boolean(
    phoneBattery?.charging && !(phoneBattery.levelPct >= phoneChargeLimitPct && phoneChargeAlertDismissed)
  );
  const temperatureC = phoneBattery?.temperatureC;
  const thermalGuard =
    Boolean(phoneBattery?.thermalGuard) || (typeof temperatureC === 'number' && temperatureC > 41);

  return (
    <>
      {!calendarConnected && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onGoogleSignIn().catch(() => {});
            }}
            disabled={isLoggingIn}
            className="min-h-[44px] sm:min-h-[38px] flex items-center gap-2 rounded-xl border border-[#747775] bg-[#ffffff] px-3 py-1.5 text-xs font-semibold text-[#1F1F1F] hover:bg-[#f4f4f5] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span>{isLoggingIn ? 'جارٍ الاتصال...' : 'تسجيل الدخول بحساب Google'}</span>
          </button>
        </div>
      )}

      {!isChargingVisible && thermalGuard && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#eef1f4]/15 bg-[#000000]/80 px-4 py-2 text-xs text-[#eef1f4]">
          <div className="flex items-center gap-2">
            <Thermometer strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0 text-[#7FFFD4]" />
            <span>تنبيه حرارة البطارية</span>
          </div>
          <span dir="ltr" className="font-mono-tabular text-[#7FFFD4]">
            {typeof temperatureC === 'number' ? `${Math.round(temperatureC)}°C` : '> 41°C'}
          </span>
        </div>
      )}
    </>
  );
};
