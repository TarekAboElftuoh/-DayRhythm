import React from 'react';
import {
  BatteryCharging,
  BellRing,
  MapPin,
  RefreshCw,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { QUIET_MODE_LABELS } from '../../engines/i18n';
import { ChargeLimitControl } from '../ChargeLimitControl';
import { GlassButton } from '../ui/GlassButton';
import { GlassSwitch } from '../ui/GlassSwitch';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';
import type { MobilePreviewViewProps } from './types';

export interface PhoneChargingCardProps {
  quietMode: MobilePreviewViewProps['quietMode'];
  phoneBattery: MobilePreviewViewProps['phoneBattery'];
  batteryEtaText: string;
  phoneChargeLimitPct: number;
  onUpdatePhoneChargeLimit: MobilePreviewViewProps['onUpdatePhoneChargeLimit'];
  smartChargeAlertEnabled: boolean;
  onToggleSmartChargeAlertEnabled: MobilePreviewViewProps['onToggleSmartChargeAlertEnabled'];
  batteryGuard: MobilePreviewViewProps['batteryGuard'];
  onToggleBypassCharging: MobilePreviewViewProps['onToggleBypassCharging'];
  onTriggerRing: MobilePreviewViewProps['onTriggerRing'];
  alarmRinging: boolean;
  onDismissTwoWay: MobilePreviewViewProps['onDismissTwoWay'];
  hasShakeUndoActive: boolean;
  onTriggerShakeUndo: MobilePreviewViewProps['onTriggerShakeUndo'];
}

/** Phone · الشحن والبطارية group: charge limit, smart charge alert, bypass mode, and synced ring test. */
export const PhoneChargingCard: React.FC<PhoneChargingCardProps> = ({
  quietMode,
  phoneBattery,
  batteryEtaText,
  phoneChargeLimitPct,
  onUpdatePhoneChargeLimit,
  smartChargeAlertEnabled,
  onToggleSmartChargeAlertEnabled,
  batteryGuard,
  onToggleBypassCharging,
  onTriggerRing,
  alarmRinging,
  onDismissTwoWay,
  hasShakeUndoActive,
  onTriggerShakeUndo,
}) => (
  <MotionMaxScope>
    <SettingsGroup title="تنبيهات شحن الهاتف" Icon={BatteryCharging}>
      <SettingsRow
        label="حالة البطارية"
        hint={
          <span className="font-mono-tabular">
            {phoneBattery ? (
              <>
                <bdi dir="ltr">{phoneBattery.levelPct}%</bdi> · {batteryEtaText}
              </>
            ) : (
              'لا تتوفر قراءة البطارية حالياً'
            )}
          </span>
        }
      >
        {hasShakeUndoActive && (
          <GlassButton
            variant="default"
            size="md"
            onClick={onTriggerShakeUndo}
            className="px-3.5 text-xs font-bold shrink-0"
          >
            <RotateCcw strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
            <span>تراجع عن آخر حذف</span>
          </GlassButton>
        )}
      </SettingsRow>

      {onToggleSmartChargeAlertEnabled && (
        <SettingsRow id="smart-charge-alert-label" label="التنبيه الذكي للشحن">
          <GlassSwitch
            ariaLabelledBy="smart-charge-alert-label"
            checked={smartChargeAlertEnabled}
            onChange={onToggleSmartChargeAlertEnabled}
          />
        </SettingsRow>
      )}

      {onUpdatePhoneChargeLimit && (
        <SettingsRow
          stacked
          label={
            <div className="flex items-center justify-between gap-2">
              <span>حد تنبيه الشحن</span>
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
          }
        >
          <ChargeLimitControl value={phoneChargeLimitPct} onChange={onUpdatePhoneChargeLimit} />
        </SettingsRow>
      )}

      {quietMode !== 'normal' && (
        <div className="py-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-400/10 px-3.5 py-1.5 text-xs text-amber-200">
            <Volume2 strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>وضع الاجتماع نشط: {QUIET_MODE_LABELS[quietMode].ar}</span>
          </div>
        </div>
      )}

      {(onTriggerRing || alarmRinging) && (
        <div className="py-3 flex flex-wrap gap-2">
          {onTriggerRing && (
            <GlassButton
              variant="default"
              size="md"
              onClick={onTriggerRing}
              className="flex-1 min-h-[48px] text-xs font-bold"
            >
              <BellRing strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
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
    </SettingsGroup>
  </MotionMaxScope>
);

export interface PhoneGpsCardProps {
  activeLocation: MobilePreviewViewProps['activeLocation'];
  onRefreshGps: MobilePreviewViewProps['onRefreshGps'];
  gpsSyncing: boolean;
}

/** Phone · توحيد GPS مع الكمبيوتر group. */
export const PhoneGpsCard: React.FC<PhoneGpsCardProps> = ({
  activeLocation,
  onRefreshGps,
  gpsSyncing,
}) => (
  <SettingsGroup title="توحيد GPS مع الكمبيوتر" Icon={MapPin}>
    <SettingsRow
      stacked
      label={activeLocation?.nameAr || 'جاري تحديد الموقع...'}
      hint={
        activeLocation ? (
          <bdi dir="ltr" className="font-mono-tabular">
            {activeLocation.lat.toFixed(4)}, {activeLocation.lng.toFixed(4)} ·{' '}
            {activeLocation.timeZone || 'Africa/Cairo'}
          </bdi>
        ) : (
          'هاتفك هو مصدر الموقع الرئيسي — يتم تحديث موقع الكمبيوتر ومواقيت الصلاة والطقس منه تلقائياً'
        )
      }
    >
      {onRefreshGps && (
        <GlassButton
          variant="primary"
          size="md"
          onClick={onRefreshGps}
          disabled={gpsSyncing}
          className="w-full"
        >
          <RefreshCw strokeWidth={1.75} className={`w-4 h-4 ${gpsSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>
            {gpsSyncing ? 'جاري قراءة GPS...' : 'تحديث موقع GPS الآن ومزامنته للكمبيوتر'}
          </span>
        </GlassButton>
      )}
    </SettingsRow>
  </SettingsGroup>
);
