import React from 'react';
import { MapPin, BatteryCharging, Smartphone, Circle, Moon, BellOff } from 'lucide-react';
import type { DashboardController } from './useDashboardController';
import { ChargingStatusCard } from './DashboardStatusStrip';

export const ContextBar: React.FC<{ d: DashboardController }> = ({ d }) => {
  const {
    language, travelState, phoneBattery, phoneChargeLimitPct, lifeProfile, dailyRhythmPlan, silentNotifications, weatherInfo, todayCalendarMeta, setShowSilentInbox,
  } = d;
  return (
    <>
      {/* 1. QUIET UNBOXED CONTEXT BAR — Date · Location · Weather · Inline Battery */}
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-x-4 gap-y-3 pb-1">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <h1 className="text-xl sm:text-2xl font-bold text-white">
              {language === 'ar' ? todayCalendarMeta.weekdayAr : todayCalendarMeta.weekdayEn}
            </h1>
            <span className="text-xs sm:text-sm text-zinc-400 font-medium">
              {language === 'ar' ? todayCalendarMeta.gregorianAr : todayCalendarMeta.gregorianEn}
            </span>
            {todayCalendarMeta.hijriFullAr && (
              <>
                <span className="text-zinc-500" aria-hidden="true">·</span>
                <span className="text-xs sm:text-sm text-zinc-500">
                  {todayCalendarMeta.hijriFullAr}
                </span>
              </>
            )}
            {Boolean(lifeProfile.whiteDaysEnabled ?? lifeProfile.fastingWhiteDays) &&
              todayCalendarMeta.isFullMoonWhiteDay && (
              <>
                <span className="text-zinc-500" aria-hidden="true">·</span>
                <span
                  className="text-xs font-semibold text-zinc-200 inline-flex items-center gap-1"
                  title="الأيام البيض"
                >
                  <Circle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                  <span>{todayCalendarMeta.hijriDay} {todayCalendarMeta.hijriMonthAr}</span>
                </span>
              </>
            )}
            {(todayCalendarMeta.isRamadan || dailyRhythmPlan.isRamadan) && (
              <>
                <span className="text-zinc-500" aria-hidden="true">·</span>
                <span
                  className="text-xs font-semibold text-[var(--dr-aqua)] inline-flex items-center gap-1"
                  title="شهر رمضان"
                >
                  <Moon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                  <span>رمضان</span>
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
            <span
              title="الموقع الحالي"
              className="text-zinc-300 font-medium inline-flex items-center gap-1"
            >
              <MapPin strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              <span>
                {travelState.active
                  ? language === 'ar'
                    ? travelState.location.nameAr
                    : travelState.location.nameEn
                  : lifeProfile.currentCityName}
              </span>
            </span>

            {weatherInfo && (
              <>
                <span className="text-zinc-500" aria-hidden="true">·</span>
                <span
                  className="font-mono-tabular text-zinc-300"
                  title={`العظمى ${weatherInfo.maxTempC}°C`}
                >
                  {weatherInfo.icon} {weatherInfo.currentTempC}°C{' '}
                  <span className="text-zinc-500 font-sans">{weatherInfo.conditionAr}</span>
                </span>
              </>
            )}

            {phoneBattery && (
              <>
                <span className="text-zinc-500" aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1 font-mono-tabular ${
                    phoneBattery.charging && phoneBattery.levelPct >= phoneChargeLimitPct
                      ? 'text-[var(--dr-success)] font-semibold'
                      : phoneBattery.charging
                        ? 'text-[var(--dr-aqua)]'
                        : 'text-zinc-400'
                  }`}
                  title={phoneBattery.deviceLabel || 'الهاتف'}
                >
                  {phoneBattery.charging ? (
                    <BatteryCharging strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                  ) : (
                    <Smartphone strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                  )}
                  <span>{phoneBattery.levelPct}%</span>
                  {phoneBattery.charging &&
                    typeof phoneBattery.chargeTimeRemainingMin === 'number' &&
                    phoneBattery.chargeTimeRemainingMin > 0 && (
                      <span className="text-xs text-zinc-400">
                        ·{' '}
                        {phoneBattery.chargeTimeRemainingMin >= 60
                          ? `${Math.floor(phoneBattery.chargeTimeRemainingMin / 60)}س ${phoneBattery.chargeTimeRemainingMin % 60}د`
                          : `${phoneBattery.chargeTimeRemainingMin}د`}
                      </span>
                    )}
                </span>
              </>
            )}

            {silentNotifications.length > 0 && (
              <>
                <span className="text-zinc-500" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => setShowSilentInbox((v) => !v)}
                  className="text-zinc-300 hover:text-[var(--dr-aqua)] font-medium cursor-pointer transition-colors inline-flex items-center gap-1.5"
                >
                  <BellOff size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                  <span>{silentNotifications.length} صامت</span>
                </button>
              </>
            )}
          </div>
        </div>
        <ChargingStatusCard d={d} />
      </header>
    </>
  );
};
