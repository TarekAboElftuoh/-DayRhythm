import { BatteryCharging, BellOff } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';

type ChargeProps = Pick<DashboardController,
  | 'phoneBattery' | 'phoneChargeLimitPct' | 'phoneChargeAlertDismissed'
  | 'onDismissPhoneChargeAlert' | 'smartChargeAudioActive'
>;

export function ChargeCompleteBanner({ d }: { d: ChargeProps }) {
  const { phoneBattery, phoneChargeLimitPct, phoneChargeAlertDismissed, onDismissPhoneChargeAlert, smartChargeAudioActive } = d;
  const atLimit = phoneBattery?.charging && phoneBattery.levelPct >= phoneChargeLimitPct;
  if (!smartChargeAudioActive && (!atLimit || phoneChargeAlertDismissed)) return null;

  return (
    <div className="rounded-xl border border-[var(--dr-success)]/45 bg-[color-mix(in_srgb,var(--dr-success)_10%,var(--bg-canvas))] sun:bg-[var(--dr-success)]/10 px-4 py-3 text-[13px] flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <BatteryCharging strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)] shrink-0" />
        <span className="font-medium text-ink">
          اكتمال الشحن (<bdi dir="ltr">{phoneBattery?.levelPct ?? phoneChargeLimitPct}%</bdi>) · افصل الشاحن عن{' '}
          <bdi>{phoneBattery?.deviceLabel || 'الهاتف'}</bdi>
        </span>
      </div>
      <GlassButton
        variant="ghost" size="sm"
        onClick={onDismissPhoneChargeAlert}
        className="min-h-[44px] shrink-0"
      >
        <BellOff strokeWidth={1.75} className="w-4 h-4" />
        <span>إيقاف التنبيه</span>
      </GlassButton>
    </div>
  );
}
