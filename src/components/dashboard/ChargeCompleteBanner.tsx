import { BatteryCharging, BellOff } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { NoticeBanner } from '../ui/NoticeBanner';
import type { DashboardController } from './useDashboardController';
import { useTr } from '../../engines/i18nLive';

type ChargeProps = Pick<DashboardController,
  | 'phoneBattery' | 'phoneChargeLimitPct' | 'phoneChargeAlertDismissed'
  | 'onDismissPhoneChargeAlert' | 'smartChargeAudioActive' | 'hasPersistentAlert'
>;

export function ChargeCompleteBanner({ d }: { d: ChargeProps }) {
  const tr = useTr();
  const { phoneBattery, phoneChargeLimitPct, phoneChargeAlertDismissed, onDismissPhoneChargeAlert, smartChargeAudioActive, hasPersistentAlert } = d;
  const atLimit = phoneBattery?.charging && phoneBattery.levelPct >= phoneChargeLimitPct;
  // Must stay boolean: NoticeBanner treats an undefined `show` as true.
  const show = !hasPersistentAlert && (smartChargeAudioActive || (!!atLimit && !phoneChargeAlertDismissed));

  return (
    <NoticeBanner
      tone="success" show={show}
      className="border-[var(--dr-success)]/45! bg-[color-mix(in_srgb,var(--dr-success)_10%,var(--bg-canvas))]! sun:bg-[var(--dr-success)]/10! flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <BatteryCharging strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)] shrink-0" />
        <span className="font-medium text-ink">
          {tr('اكتمال الشحن', 'Charging complete')} (<bdi dir="ltr">{phoneBattery?.levelPct ?? phoneChargeLimitPct}%</bdi>) · {tr('افصل الشاحن عن', 'unplug')}{' '}
          <bdi>{phoneBattery?.deviceLabel || tr('الهاتف', 'the phone')}</bdi>
        </span>
      </div>
      <GlassButton
        variant="ghost" size="sm"
        onClick={onDismissPhoneChargeAlert}
        className="min-h-[44px] shrink-0"
      >
        <BellOff strokeWidth={1.75} className="w-4 h-4" />
        <span>{tr('إيقاف التنبيه', 'Stop alert')}</span>
      </GlassButton>
    </NoticeBanner>
  );
}
