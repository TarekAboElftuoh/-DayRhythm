import React from 'react';
import { MapPin, BatteryCharging, Smartphone, Circle, Moon, BellOff, Thermometer } from 'lucide-react';
import type { DashboardController } from './useDashboardController';
import { ChargingStatusCard } from './DashboardStatusStrip';
import { shouldShowChargingCard } from './ChargingStatusCard';
import { GoogleSignInButton } from './GoogleSignInButton';
import { DesktopClock } from './DesktopClock';
import { useIsMobileViewport } from '../lifeProfile/types';
import { isMobileDevice, isWindowsNative } from '../../services/platform';
import { hijriEn, hijriMonthEn, weatherConditionEn } from './todayEnglish';
import { useTr } from '../../engines/i18nLive';

export const ContextBar: React.FC<{ d: DashboardController }> = ({ d }) => {
  const tr = useTr();
  const {
    language, travelState, phoneBattery, phoneChargeLimitPct, lifeProfile, dailyRhythmPlan, silentNotifications, weatherInfo, todayCalendarMeta, showSilentInbox, setShowSilentInbox,
  } = d;
  const isMobile = useIsMobileViewport();
  return (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-x-4 gap-y-3 pb-1">
      <div className="dr-sky-backing space-y-1 min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-[clamp(21px,6.2vw,26px)] leading-9 sm:text-[28px] font-bold text-ink">
            {language === 'ar' ? todayCalendarMeta.weekdayAr : todayCalendarMeta.weekdayEn}
          </h1>
          <span className="text-[13px] sm:text-sm text-[var(--text-muted)] font-medium">
            {language === 'ar' ? todayCalendarMeta.gregorianAr : todayCalendarMeta.gregorianEn}
          </span>
          {todayCalendarMeta.hijriFullAr && (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span className="text-[13px] sm:text-sm text-[var(--text-muted)]">
                {tr(todayCalendarMeta.hijriFullAr, hijriEn(todayCalendarMeta))}
              </span>
            </>
          )}
          {Boolean(lifeProfile.whiteDaysEnabled ?? lifeProfile.fastingWhiteDays) &&
            todayCalendarMeta.isFullMoonWhiteDay && (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span
                className="text-[13px] font-semibold text-ink inline-flex items-center gap-1"
                title={tr('الأيام البيض', 'White days')}
              >
                <Circle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                <span><bdi dir="ltr">{todayCalendarMeta.hijriDay}</bdi> {tr(todayCalendarMeta.hijriMonthAr, hijriMonthEn(todayCalendarMeta.hijriMonth))}</span>
              </span>
            </>
          )}
          {(todayCalendarMeta.isRamadan || dailyRhythmPlan.isRamadan) && (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span
                className="text-[13px] font-semibold text-[var(--dr-aqua)] inline-flex items-center gap-1"
                title={tr('شهر رمضان', 'Month of Ramadan')}
              >
                <Moon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                <span>{tr('رمضان', 'Ramadan')}</span>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--text-muted)]">
          <span
            title={tr('الموقع الحالي', 'Current location')}
            className="text-ink font-medium inline-flex items-center gap-1"
          >
            <MapPin strokeWidth={1.75} className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
            <bdi>
              {travelState.active
                ? language === 'ar'
                  ? travelState.location.nameAr
                  : travelState.location.nameEn
                : lifeProfile.currentCityName}
            </bdi>
          </span>

          {weatherInfo && (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span
                className="inline-flex items-center gap-1 text-ink"
                title={tr(`العظمى ${weatherInfo.maxTempC}°C`, `High ${weatherInfo.maxTempC}°C`)}
              >
                <Thermometer size={16} strokeWidth={1.5} aria-hidden="true" />
                <bdi dir="ltr" className="font-mono-tabular">{weatherInfo.currentTempC}°C</bdi>
                <span className="text-[var(--text-muted)]">{tr(weatherInfo.conditionAr, weatherConditionEn(weatherInfo.weatherCode))}</span>
              </span>
            </>
          )}

          {phoneBattery && !isMobile && !shouldShowChargingCard(phoneBattery, phoneBattery.chargeLimitPct ?? phoneChargeLimitPct) && (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-mono-tabular ${
                  phoneBattery.charging && phoneBattery.levelPct >= phoneChargeLimitPct
                    ? 'text-[var(--dr-success)] font-semibold'
                    : phoneBattery.charging
                      ? 'text-[var(--dr-aqua)]'
                      : 'text-[var(--text-muted)]'
                }`}
                title={phoneBattery.deviceLabel || tr('الهاتف', 'Phone')}
              >
                {phoneBattery.charging ? (
                  <BatteryCharging strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Smartphone strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <bdi dir="ltr">{phoneBattery.levelPct}%</bdi>
                {phoneBattery.charging &&
                  typeof phoneBattery.chargeTimeRemainingMin === 'number' &&
                  phoneBattery.chargeTimeRemainingMin > 0 && (
                    <span className="text-[13px] text-[var(--text-muted)]">
                      ·{' '}
                      {phoneBattery.chargeTimeRemainingMin >= 60 ? (
                        <>
                          <bdi dir="ltr">{Math.floor(phoneBattery.chargeTimeRemainingMin / 60)}</bdi>{tr('س', 'h')}{' '}
                          <bdi dir="ltr">{phoneBattery.chargeTimeRemainingMin % 60}</bdi>{tr('د', 'm')}
                        </>
                      ) : (
                        <>
                          <bdi dir="ltr">{phoneBattery.chargeTimeRemainingMin}</bdi>{tr('د', 'm')}
                        </>
                      )}
                    </span>
                  )}
              </span>
            </>
          )}

          {(silentNotifications.length > 0 || showSilentInbox) && (
            <>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <button
                type="button"
                aria-expanded={showSilentInbox}
                aria-controls="dashboard-silent-inbox"
                onClick={() => setShowSilentInbox((v) => !v)}
                className="text-ink hover:text-[var(--dr-aqua)] font-medium dr-press cursor-pointer min-h-11 min-w-11 rounded-lg px-2 inline-flex items-center gap-2"
              >
                <BellOff size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                <span>{tr('تنبيهات صامتة', 'Silent alerts')} <bdi dir="ltr">({silentNotifications.length})</bdi></span>
              </button>
            </>
          )}
          {!d.calendarConnected && <GoogleSignInButton d={d} className="-my-1.5 ms-auto md:hidden" />}
        </div>
      </div>
      <div className="max-md:contents md:flex md:items-center md:gap-4">
        {!d.calendarConnected && <GoogleSignInButton d={d} className="max-md:hidden" />}
        <ChargingStatusCard d={d} />
        {(isWindowsNative() || (!isMobile && !isMobileDevice())) && (
          <DesktopClock
            nowMinutes={d.nowMinutes} language={language} prayers={d.prayers}
            hijriDay={todayCalendarMeta.hijriDay} isFriday={todayCalendarMeta.weekdayEn === 'Friday'}
          />
        )}
      </div>
    </div>
  );
};
