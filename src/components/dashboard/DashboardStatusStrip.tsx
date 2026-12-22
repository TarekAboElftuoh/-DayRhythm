import React from 'react';
import { Thermometer } from 'lucide-react';
import type { DashboardController } from './useDashboardController';
import { ChargingStatusCard, shouldShowChargingCard } from './ChargingStatusCard';
import { NoticeBanner } from '../ui/NoticeBanner';
import { FastingStatusPill } from './FastingStatusPill';
import { ScreenShieldPill } from './ScreenShieldPill';

export { ChargingStatusCard, shouldShowChargingCard };

/** Today-tab status: Google sign-in and standalone thermal alert when not charging. */
export const DashboardStatusStrip: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    calendarConnected, isLoggingIn, onGoogleSignIn, phoneBattery, phoneChargeLimitPct,
    dailyRhythmPlan, activeTimeZone, onChangeFastingOverride, showToast,
  } = d;
  const isChargingVisible = shouldShowChargingCard(phoneBattery, phoneChargeLimitPct);
  const temperatureC = phoneBattery?.temperatureC;
  const thermalGuard =
    Boolean(phoneBattery?.thermalGuard) || (typeof temperatureC === 'number' && temperatureC > 41);

  return (
    <>
      <FastingStatusPill
        isFastingToday={Boolean(dailyRhythmPlan.isFastingToday)}
        autoFastToday={Boolean(dailyRhythmPlan.autoFastToday)}
        fastingReasonAr={dailyRhythmPlan.fastingReasonAr}
        onChangeFastingOverride={onChangeFastingOverride}
        showToast={showToast}
      />
      <ScreenShieldPill
        bedtimeMin={dailyRhythmPlan.bedtimeMin}
        wakeMin={dailyRhythmPlan.wakeMin}
        timeZone={activeTimeZone}
      />
      {!calendarConnected && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onGoogleSignIn().catch(() => {});
            }}
            disabled={isLoggingIn}
            className="min-h-[44px] min-w-11 w-auto justify-center flex items-center gap-2 rounded-xl border border-[#747775] bg-ink sun:bg-well px-3 py-1.5 text-[13px] font-semibold text-[#1F1F1F] hover:bg-[#f4f4f5] dr-press cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
            </svg>
            <span>{isLoggingIn ? 'جارٍ الاتصال…' : <>تسجيل الدخول بحساب <bdi dir="ltr">Google</bdi></>}</span>
          </button>
        </div>
      )}

      <NoticeBanner tone="info" show={!isChargingVisible && thermalGuard} className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Thermometer strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
            <span>تنبيه حرارة البطارية</span>
          </div>
          <span dir="ltr" className="font-mono-tabular text-[var(--dr-aqua)]">
            {typeof temperatureC === 'number' ? `${Math.round(temperatureC)}°C` : '> 41°C'}
          </span>
      </NoticeBanner>
    </>
  );
};
