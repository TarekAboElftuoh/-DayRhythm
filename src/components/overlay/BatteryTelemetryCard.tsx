import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { BatteryCharging } from 'lucide-react';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import { ChargeLimitControl } from '../ChargeLimitControl';

export const BatteryTelemetryCard: React.FC<{
  phoneBattery?: PhoneBatteryTelemetry | null;
  batteryFresh: boolean;
  batteryAtLimit: boolean;
  batteryEtaLabel: string;
  onChangeChargeLimit?: (pct: number) => void;
}> = ({
  phoneBattery, batteryFresh, batteryAtLimit, batteryEtaLabel, onChangeChargeLimit,
}) => {
  return (
    <MotionMaxScope>
        {/* Card 2: Live Phone Battery & Charging ETA */}
        <section className="rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-4 md:p-5 space-y-4">
          {/* Header row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <BatteryCharging strokeWidth={1.75}
                className={`w-4 h-4 shrink-0 ${
                  batteryAtLimit
                    ? 'text-[var(--dr-success)]'
                    : batteryFresh && phoneBattery?.charging
                      ? 'text-amber-300'
                      : 'text-[#7FFFD4]/60'
                }`}
              />
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white leading-tight">بطارية الهاتف</h2>
                <p className="text-xs text-zinc-500 leading-tight truncate">
                  {phoneBattery?.deviceLabel
                    ? phoneBattery.deviceLabel
                    : 'مباشر عبر التطبيق'}
                </p>
              </div>
            </div>
            {batteryFresh && phoneBattery && (
              <div className="text-start shrink-0">
                <div
                  className={`font-mono-tabular text-2xl md:text-3xl font-extrabold leading-none tabular-nums ${
                    batteryAtLimit
                      ? 'text-[var(--dr-success)]'
                      : phoneBattery.charging
                        ? 'text-amber-300'
                        : 'text-white'
                  }`}
                >
                  {phoneBattery.levelPct}%
                </div>
                <div className="font-mono-tabular text-xs md:text-sm text-zinc-400 mt-1 text-start">
                  {phoneBattery.charging
                    ? batteryEtaLabel || 'يشحن الآن'
                    : 'غير متصل'}
                </div>
              </div>
            )}
          </div>

          {batteryFresh && phoneBattery ? (
            <div className="space-y-2.5">
              {/* Progress bar */}
              <div className="h-2 md:h-3 rounded-full bg-white/[0.07] overflow-hidden">
                <m.div
                  className={`h-full rounded-full ${
                    batteryAtLimit
                      ? 'bg-[var(--dr-success)]'
                      : phoneBattery.charging
                        ? 'bg-amber-400'
                        : 'bg-[var(--dr-aqua)]'
                  }`}
                  initial={false}
                  animate={{ width: `${Math.min(100, Math.max(2, phoneBattery.levelPct))}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                />
              </div>

              <AnimatePresence>
                {batteryAtLimit && (
                  <m.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="rounded-xl border border-[#4ADE80]/25 bg-[#4ADE80]/8 px-3 py-2 text-xs text-[var(--dr-success)] font-semibold"
                  >
                    وصل إلى الحد المحدد ({phoneBattery.chargeLimitPct}%) — افصل الشاحن.
                  </m.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/[0.08] bg-white/[0.02] px-4 py-5 flex flex-col items-center gap-2 text-center">
              <BatteryCharging strokeWidth={1.5} className="w-6 h-6 text-zinc-600" />
              <div className="text-sm font-semibold text-zinc-300">الهاتف غير متصل حالياً</div>
              <div className="text-xs text-zinc-500 leading-relaxed">
                افتح التطبيق على هاتفك بحساب Google نفسه لعرض الشحن هنا.
              </div>
            </div>
          )}

          {onChangeChargeLimit && (
            <div className="space-y-1.5 pt-2 border-t border-white/[0.05]">
              <div className="text-xs text-zinc-500">تنبيه عند</div>
              <ChargeLimitControl
                layoutId="overlay-charge-limit"
                value={phoneBattery?.chargeLimitPct ?? 90}
                onChange={onChangeChargeLimit}
              />
            </div>
          )}
        </section>

    </MotionMaxScope>
  );
};
