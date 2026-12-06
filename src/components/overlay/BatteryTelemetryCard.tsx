import { BatteryCharging } from 'lucide-react';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import { ChargeLimitControl } from '../ChargeLimitControl';

export function BatteryTelemetryCard({
  phoneBattery, phoneChargeLimitPct, batteryFresh, batteryAtLimit, batteryEtaLabel, onChangeChargeLimit,
}: {
  phoneBattery?: PhoneBatteryTelemetry | null;
  phoneChargeLimitPct: number;
  batteryFresh: boolean;
  batteryAtLimit: boolean;
  batteryEtaLabel: string;
  onChangeChargeLimit?: (pct: number) => void;
}) {
  return (
    <section dir="rtl" className="rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <BatteryCharging aria-hidden="true" className="h-4 w-4 text-[#7FFFD4]" strokeWidth={1.75} />
          بطارية الهاتف
        </h2>
        <span className="font-mono-tabular text-xs text-zinc-400">
          {batteryFresh && phoneBattery ? (
            <>
              <bdi dir="ltr">{phoneBattery.levelPct}%</bdi> · {batteryAtLimit
                ? 'وصل إلى الحد المحدد'
                : phoneBattery.charging ? batteryEtaLabel || 'يشحن الآن' : 'غير متصل بالشاحن'}
            </>
          ) : 'الهاتف غير متصل حالياً'}
        </span>
      </div>
      {onChangeChargeLimit && <ChargeLimitControl value={phoneChargeLimitPct} onChange={onChangeChargeLimit} />}
    </section>
  );
}
