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
    <div className="rounded-xl border border-[var(--dr-success)]/45 bg-[var(--dr-success)]/10 px-4 py-2.5 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <BatteryCharging strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-success)] shrink-0" />
        <span className="font-medium text-[var(--text-primary)]">
          اكتمال الشحن (<bdi dir="ltr">{phoneBattery?.levelPct ?? phoneChargeLimitPct}%</bdi>) · افصل الشاحن عن{' '}
          {phoneBattery?.deviceLabel || 'الهاتف'}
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
