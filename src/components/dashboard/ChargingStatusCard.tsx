import React from 'react';
import { BatteryCharging, Thermometer, Zap } from 'lucide-react';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import type { DashboardController } from './useDashboardController';

/** Pure visibility rule: stay visible while charging below limit; hide at limit or when unplugged. */
export function shouldShowChargingCard(
  phoneBattery: PhoneBatteryTelemetry | null | undefined,
  phoneChargeLimitPct: number
): boolean {
  if (!phoneBattery?.charging) return false;
  const limitPct = Math.min(100, Math.max(50, Math.round(phoneChargeLimitPct)));
  return phoneBattery.levelPct < limitPct;
}

function formatRemainingTime(minutes: number | null | undefined): string | null {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return null;
  }
  const rounded = Math.round(minutes);
  if (rounded >= 60) {
    const hours = Math.floor(rounded / 60);
    const mins = rounded % 60;
    return mins > 0 ? `~${hours} س ${mins} د` : `~${hours} س`;
  }
  return `~${rounded} د`;
}

/** Minimalist AMOLED live phone charging card (slotted into ContextBar on desktop, full-width on mobile). */
export const ChargingStatusCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const { phoneBattery, phoneChargeLimitPct } = d;
  const effectiveLimitPct = phoneBattery?.chargeLimitPct ?? phoneChargeLimitPct;
  if (!shouldShowChargingCard(phoneBattery, effectiveLimitPct) || !phoneBattery) return null;

  const limitPct = Math.min(100, Math.max(50, Math.round(effectiveLimitPct)));
  const levelPct = Math.min(100, Math.max(0, Math.round(phoneBattery.levelPct)));
  const temperatureC = phoneBattery.temperatureC;
  const fastCharging = Boolean(phoneBattery.fastCharging);
  const thermalGuard =
    Boolean(phoneBattery.thermalGuard) || (typeof temperatureC === 'number' && temperatureC > 41);

  const etaLabel = formatRemainingTime(phoneBattery.chargeTimeRemainingMin);
  const statusPillText =
    levelPct >= limitPct ? 'اكتمل للحد' : etaLabel ? `متبقي ${etaLabel}` : 'جاري الحساب...';

  return (
    <section
      aria-label="حالة شحن الهاتف"
      className="w-full md:w-fit md:min-w-[290px] md:max-w-sm shrink-0 rounded-2xl border border-[rgba(255,255,255,0.12)] border-s-2 border-s-[#7FFFD4]/80 bg-transparent px-4 py-3 text-xs text-[var(--text-primary)] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:border-s-[#0a7a61] [html.theme-sun_&]:bg-transparent"
    >
      {/* Header row: pulse dot + icon + device badge + status pill */}
      <div className="flex items-center justify-between gap-2.5 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/25 bg-transparent text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/25 [html.theme-sun_&]:bg-transparent [html.theme-sun_&]:text-[#0a7a61]"
          >
            <BatteryCharging strokeWidth={1.75} className="w-3.5 h-3.5" />
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[rgba(255,255,255,0.12)] bg-transparent px-2 py-0.5 text-[11px] font-semibold text-[#eef1f4] truncate [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-transparent [html.theme-sun_&]:text-[#0b0d10]">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#7FFFD4] animate-pulse [html.theme-sun_&]:bg-[#0a7a61]"
            />
            <span className="truncate">{phoneBattery.deviceLabel || 'الهاتف'}</span>
          </span>

          {fastCharging && (
            <span className="inline-flex items-center gap-0.5 rounded-lg border border-[#7FFFD4]/35 bg-transparent px-1.5 py-0.5 text-[10px] font-mono-tabular tabular-nums font-semibold text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/35 [html.theme-sun_&]:bg-transparent [html.theme-sun_&]:text-[#0a7a61]">
              <Zap strokeWidth={2} className="w-2.5 h-2.5 shrink-0" />
              <span>100W</span>
            </span>
          )}

          {thermalGuard && (
            <span
              className="inline-flex items-center gap-0.5 rounded-lg border border-[rgba(255,255,255,0.12)] bg-transparent px-1.5 py-0.5 text-[10px] font-mono-tabular tabular-nums font-medium text-[#eef1f4]/90 [html.theme-sun_&]:border-black/15 [html.theme-sun_&]:bg-transparent [html.theme-sun_&]:text-[#0b0d10]"
              title={typeof temperatureC === 'number' ? `${temperatureC}°C` : '> 41°C'}
            >
              <Thermometer
                strokeWidth={1.75}
                className="w-2.5 h-2.5 shrink-0 text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61]"
              />
              <span dir="ltr">
                {typeof temperatureC === 'number' ? `${Math.round(temperatureC)}°C` : '> 41°C'}
              </span>
            </span>
          )}
        </div>

        <span className="shrink-0 rounded-full border border-[#7FFFD4]/25 bg-transparent px-2.5 py-0.5 text-[11px] font-mono-tabular tabular-nums font-medium text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/25 [html.theme-sun_&]:bg-transparent [html.theme-sun_&]:text-[#0a7a61]">
          {statusPillText}
        </span>
      </div>

      {/* Hero metric hierarchy: large tabular % -> target limit + remaining hint */}
      <div className="mt-2.5 flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2" dir="ltr">
          <span className="font-mono-tabular tabular-nums text-2xl font-bold leading-none tracking-tight text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61]">
            {levelPct}%
          </span>
          <span className="font-mono-tabular tabular-nums text-xs font-medium text-[#eef1f4]/60 [html.theme-sun_&]:text-[#52525b]">
            → {limitPct}%
          </span>
        </div>

        <span className="text-[11px] text-[#eef1f4]/65 [html.theme-sun_&]:text-[#52525b]">
          {etaLabel ? 'وقت الاكتمال التقديري' : 'قيد الشحن الآن'}
        </span>
      </div>

      {/* Precision progress bar with chargeLimitPct tick marker */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={levelPct}
        aria-label={`نسبة شحن الهاتف ${levelPct}% من حد ${limitPct}%`}
        className="relative mt-2.5 h-2 w-full rounded-full border border-[rgba(255,255,255,0.12)] bg-white/[0.06] [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.05]"
      >
        <div
          className="h-full rounded-full transition-all duration-500 bg-gradient-to-l from-[#7FFFD4] to-[#2dd4bf] [html.theme-sun_&]:from-[#0a7a61] [html.theme-sun_&]:to-[#14b8a6]"
          style={{ width: `${levelPct}%` }}
        />
        {limitPct < 100 && (
          <span
            aria-hidden="true"
            title={`الحد المستهدف ${limitPct}%`}
            className="absolute -top-0.5 -bottom-0.5 w-0.5 rounded-full bg-[#eef1f4]/85 [html.theme-sun_&]:bg-[#0b0d10]/70"
            style={{ insetInlineStart: `${limitPct}%` }}
          />
        )}
      </div>
    </section>
  );
};
