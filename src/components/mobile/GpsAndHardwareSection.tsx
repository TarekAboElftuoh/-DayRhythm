import { DEFAULT_TZ } from '../../engines/prayer/defaultTimeZone';
import React from 'react';
import { BellRing, RefreshCw, RotateCcw, Volume2 } from 'lucide-react';
import { QUIET_MODE_LABELS } from '../../engines/i18n';
import { ChargeLimitControl } from '../ChargeLimitControl';
import { GlassButton } from '../ui/GlassButton';
import { GlassSwitch } from '../ui/GlassSwitch';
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
  hasShakeUndoActive,
  onTriggerShakeUndo,
}) => (
  <SettingsGroup title="تنبيهات شحن الهاتف" topic="charging">
      <SettingsRow
        label="حالة البطارية"
        hint={
          <span className="font-mono-tabular">
            {phoneBattery ? (
              <>
                <bdi dir="ltr">{phoneBattery.levelPct}%</bdi> · {batteryEtaText}
                <span aria-hidden="true" className="mt-2 mb-1 block h-2 overflow-hidden rounded-full bg-track">
                  <span className="block h-full rounded-full bg-[var(--dr-aqua)]" style={{ width: `${Math.min(100, Math.max(0, phoneBattery.levelPct))}%` }} />
                </span>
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
        <>
          <SettingsRow stacked label="حد تنبيه الشحن">
            <ChargeLimitControl value={phoneChargeLimitPct} onChange={onUpdatePhoneChargeLimit} />
          </SettingsRow>
          <SettingsRow id="bypass-charge-limit-label" label="تجاهل الحد مؤقتًا">
            <GlassSwitch
              ariaLabelledBy="bypass-charge-limit-label"
              checked={batteryGuard.bypassChargingLimitPct !== null}
              onChange={(checked) =>
                onToggleBypassCharging(checked ? phoneChargeLimitPct : null)
              }
              className="shrink-0"
            />
          </SettingsRow>
        </>
      )}

      {quietMode !== 'normal' && (
        <div className="py-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/35 bg-amber-400/10 px-3.5 py-1.5 text-xs text-amber-200">
            <Volume2 strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>وضع الاجتماع نشط: {QUIET_MODE_LABELS[quietMode].ar}</span>
          </div>
        </div>
      )}

      {onTriggerRing && (
        <div className="py-3 flex flex-wrap gap-2">
          <GlassButton
            variant="default"
            size="md"
            onClick={onTriggerRing}
            className="flex-1 min-h-[48px] text-xs font-bold"
          >
            <BellRing strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>اختبار التنبيه المتزامن</span>
          </GlassButton>
        </div>
      )}
  </SettingsGroup>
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
  <SettingsGroup title="توحيد GPS مع الكمبيوتر" topic="location">
    <SettingsRow
      stacked
      label={activeLocation?.nameAr || 'جارٍ تحديد الموقع...'}
      hint={
        activeLocation ? (
          <bdi dir="ltr" className="font-mono-tabular">
            {activeLocation.lat.toFixed(4)}, {activeLocation.lng.toFixed(4)} ·{' '}
            {activeLocation.timeZone || DEFAULT_TZ}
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
            {gpsSyncing ? 'جارٍ قراءة GPS...' : 'تحديث الموقع'}
          </span>
        </GlassButton>
      )}
    </SettingsRow>
  </SettingsGroup>
);
