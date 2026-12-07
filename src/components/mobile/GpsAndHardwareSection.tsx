import React, { useEffect, useState } from 'react';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import {
  BatteryCharging,
  MapPin,
  BellRing,
  CheckCircle2,
  Cloud,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Volume2,
  VolumeX,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
  Clock,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import {
  AppLanguage,
  BatteryGuardState,
  GeoLocation,
  HydrationDayLog,
  PhoneBatteryTelemetry,
  PrayerTimeItem,
  QuietModeType,
  ScheduleBlock,
  TravelState,
} from '../../types/dayrhythm';
import { LiveAlertsLeadMinutes, OnePlusDeviceSettings } from '../../firebase';
import { QUIET_MODE_LABELS } from '../../engines/i18n';
import { ChargeLimitControl } from '../ChargeLimitControl';
import {
  type AndroidPermissionsStatus,
  getAndroidPermissionsStatus,
  isAndroidNative,
  openLiveAlertSettings,
} from '../../services/androidPermissions';
import type { MobilePreviewViewProps } from './types';
import { GlassButton } from '../ui/GlassButton';

export const GpsAndHardwareSection: React.FC<{
  activeLocation: MobilePreviewViewProps['activeLocation'];
  onRefreshGps: MobilePreviewViewProps['onRefreshGps'];
  gpsSyncing: boolean;
  quietMode: MobilePreviewViewProps['quietMode'];
  quietRemainingSec: number;
  phoneBattery: MobilePreviewViewProps['phoneBattery'];
  batteryEtaText: string;
  phoneChargeLimitPct: number;
  onUpdatePhoneChargeLimit: MobilePreviewViewProps['onUpdatePhoneChargeLimit'];
  smartChargeAlertEnabled: boolean;
  onToggleSmartChargeAlertEnabled: MobilePreviewViewProps['onToggleSmartChargeAlertEnabled'];
  batteryGuard: MobilePreviewViewProps['batteryGuard'];
  onToggleBypassCharging: MobilePreviewViewProps['onToggleBypassCharging'];
  onSimulateCharge90: MobilePreviewViewProps['onSimulateCharge90'];
  onSimulatePowerDisconnect: MobilePreviewViewProps['onSimulatePowerDisconnect'];
  onSimulateBedtimeLowBattery: MobilePreviewViewProps['onSimulateBedtimeLowBattery'];
  onTriggerRing: MobilePreviewViewProps['onTriggerRing'];
  alarmRinging: boolean;
  onDismissTwoWay: MobilePreviewViewProps['onDismissTwoWay'];
  hasShakeUndoActive: boolean;
  onTriggerShakeUndo: MobilePreviewViewProps['onTriggerShakeUndo'];
}> = (props) => {
  const {
    activeLocation, onRefreshGps, gpsSyncing, quietMode, quietRemainingSec,
    phoneBattery, batteryEtaText, phoneChargeLimitPct, onUpdatePhoneChargeLimit,
    smartChargeAlertEnabled, onToggleSmartChargeAlertEnabled,
    batteryGuard, onToggleBypassCharging, onSimulateCharge90,
    onSimulatePowerDisconnect, onSimulateBedtimeLowBattery,
    onTriggerRing, alarmRinging, onDismissTwoWay,
    hasShakeUndoActive, onTriggerShakeUndo,
  } = props;
  return (
    <MotionMaxScope>
      {/* Primary Section 2: GPS (the phone is the location source for the PC) */}
      <div className="grid grid-cols-1 gap-4">
        {/* GPS Authority -> PC */}
        <section className="rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-4 space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <MapPin strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              <span>توحيد GPS مع الكمبيوتر</span>
            </h2>
            <p className="text-xs text-zinc-400">
              هاتفك هو مصدر الموقع الرئيسي — يتم تحديث موقع الكمبيوتر ومواقيت الصلاة والطقس منه تلقائياً
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.06] bg-[var(--bg-surface)] px-4 py-3 space-y-1">
            <div className="text-sm font-bold text-white">
              {activeLocation?.nameAr || 'جاري تحديد الموقع...'}
            </div>
            {activeLocation && (
              <div className="font-mono-tabular text-xs text-zinc-400">
                {activeLocation.lat.toFixed(4)}, {activeLocation.lng.toFixed(4)} ·{' '}
                {activeLocation.timeZone || 'Africa/Cairo'}
              </div>
            )}
          </div>

          {onRefreshGps && (
            <GlassButton
              variant="primary"
              size="md"
              onClick={onRefreshGps}
              disabled={gpsSyncing}
              className="w-full"
            >
              <RefreshCw strokeWidth={1.75} className={`w-4 h-4 ${gpsSyncing ? 'animate-spin' : ''}`} />
              <span>
                {gpsSyncing ? 'جاري قراءة GPS...' : 'تحديث موقع GPS الآن ومزامنته للكمبيوتر'}
              </span>
            </GlassButton>
          )}
        </section>

      </div>

      {/* Compact read-only status pill when Meeting Mode is active */}
      {quietMode !== 'normal' && (
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-400/10 px-3.5 py-1.5 text-xs text-amber-200">
          <Volume2 strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          <span>وضع الاجتماع نشط: {QUIET_MODE_LABELS[quietMode].ar}</span>
        </div>
      )}

      {/* Hardware Controls: Bypass Charging, Charge Limit & Synced Alarm Test */}
      <section className="rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <BatteryCharging strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              <span>تنبيهات شحن الهاتف</span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
              {phoneBattery
                ? `${phoneBattery.levelPct}% · ${batteryEtaText}`
                : 'لا تتوفر قراءة البطارية حالياً'}
            </p>
          </div>
          {hasShakeUndoActive && (
            <GlassButton
              variant="default"
              size="md"
              onClick={onTriggerShakeUndo}
              className="px-3.5 text-xs font-bold"
            >
              <RotateCcw strokeWidth={1.75} className="w-4 h-4" />
              <span>تراجع عن آخر حذف</span>
            </GlassButton>
          )}
        </div>

        <div className="space-y-3">
          {onToggleSmartChargeAlertEnabled && (
            <GlassButton
              variant={smartChargeAlertEnabled ? 'pill-active' : 'pill'}
              size="md"
              onClick={onToggleSmartChargeAlertEnabled}
              aria-pressed={smartChargeAlertEnabled}
              className="w-full px-3.5 text-xs font-bold"
            >
              {smartChargeAlertEnabled ? (
                <Volume2 strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              ) : (
                <VolumeX strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              )}
              <span>{smartChargeAlertEnabled ? 'التنبيه الذكي للشحن مفعّل' : 'التنبيه الذكي للشحن متوقف'}</span>
            </GlassButton>
          )}
          {onUpdatePhoneChargeLimit && (
            <div dir="rtl" className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-200">
                  حد تنبيه الشحن
                </span>
                <div className="flex items-center gap-2">
                  <GlassButton
                    variant={batteryGuard.bypassChargingLimitPct !== null ? 'pill-active' : 'pill'}
                    size="sm"
                    onClick={() =>
                      onToggleBypassCharging(
                        batteryGuard.bypassChargingLimitPct === null ? phoneChargeLimitPct : null
                      )
                    }
                    aria-pressed={batteryGuard.bypassChargingLimitPct !== null}
                    className="px-2.5 font-bold"
                  >
                    {batteryGuard.bypassChargingLimitPct !== null ? 'تجاوزي نشط' : 'عادي'}
                  </GlassButton>
                </div>
              </div>

              <ChargeLimitControl value={phoneChargeLimitPct} onChange={onUpdatePhoneChargeLimit} />
            </div>
          )}
        </div>

        {(onTriggerRing || alarmRinging) && (
          <div className="pt-3 border-t border-white/[0.06] flex flex-wrap gap-2">
            {onTriggerRing && (
              <GlassButton
                variant="default"
                size="md"
                onClick={onTriggerRing}
                className="flex-1 min-h-[48px] text-xs font-bold"
              >
                <BellRing strokeWidth={1.75} className="w-4 h-4 shrink-0" />
                <span>اختبار التنبيه المتزامن</span>
              </GlassButton>
            )}
            {alarmRinging && (
              <GlassButton
                variant="primary"
                size="md"
                onClick={onDismissTwoWay}
                className="flex-1 min-h-[48px] text-xs font-bold"
              >
                إيقاف على الجهازين الآن
              </GlassButton>
            )}
          </div>
        )}
      </section>

    </MotionMaxScope>
  );
};
