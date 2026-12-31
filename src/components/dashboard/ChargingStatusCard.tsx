import React from 'react';
import { BatteryCharging, Thermometer, Zap } from 'lucide-react';
import type { PhoneBatteryTelemetry } from '../../types/dayrhythm';
import type { DashboardController } from './useDashboardController';
import { formatDurationUi, useTr } from '../../engines/i18nLive';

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
    return formatDurationUi(rounded);
  }
  return formatDurationUi(rounded);
}

/** Minimalist AMOLED live phone charging card (slotted into ContextBar on desktop, full-width on mobile). */
export const ChargingStatusCard: React.FC<{ d: DashboardController }> = ({ d }) => {
  const tr = useTr();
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
  const accent = 'text-[var(--dr-aqua)]';
  const muted = 'text-[var(--text-muted)]';

  return (
    <section
      aria-label={tr('حالة شحن الهاتف', 'Phone charging status')}
      className="w-full md:w-fit md:min-w-[280px] md:max-w-sm shrink-0 rounded-xl border border-[var(--border-subtle)] bg-transparent px-4 py-3 text-xs text-ink"
    >
      {/* Meta row: quiet icon + device label, optional inline flags */}
      <div className={`flex items-center gap-2 min-w-0 text-[11px] ${muted}`}>
        <BatteryCharging strokeWidth={1.75} aria-hidden="true" className={`w-4 h-4 shrink-0 ${accent}`} />
        <bdi className="truncate text-[13px]">{phoneBattery.deviceLabel || tr('الهاتف', 'Phone')}</bdi>
        {fastCharging && (
          <span className={`ms-auto inline-flex items-center gap-1 font-mono-tabular tabular-nums ${accent}`}>
            <Zap strokeWidth={2} className="w-3 h-3 shrink-0" />
            <bdi dir="ltr">100W</bdi>
          </span>
        )}
        {thermalGuard && (
          <bdi
            dir="ltr"
            title={typeof temperatureC === 'number' ? `${temperatureC}°C` : '> 41°C'}
            className={`inline-flex items-center gap-1 font-mono-tabular tabular-nums ${fastCharging ? '' : 'ms-auto'}`}
          >
            <Thermometer strokeWidth={1.75} className="w-3 h-3 shrink-0" />
            {typeof temperatureC === 'number' ? `${Math.round(temperatureC)}°C` : '> 41°C'}
          </bdi>
        )}
      </div>

      {/* Hero: dominant % + subtle target, single-line ETA */}
      <div className="mt-2 flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2" dir="ltr">
          <bdi dir="ltr" className={`font-mono-tabular tabular-nums text-2xl font-semibold leading-none ${accent}`}>
            {levelPct}%
          </bdi>
          <bdi dir="ltr" className={`font-mono-tabular tabular-nums text-xs ${muted}`}>/ {limitPct}%</bdi>
        </div>
        <span className={`text-[13px] ${muted}`}>{etaLabel ? <>{tr('المتبقي نحو', 'About')} <bdi dir="ltr">{etaLabel}</bdi>{tr('', ' left')}</> : tr('جارٍ الحساب', 'Calculating')}</span>
      </div>

      {/* Hairline progress with limit tick */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={levelPct}
        aria-label={tr(`نسبة شحن الهاتف ${levelPct}% من حد ${limitPct}%`, `Phone charge ${levelPct}% of a ${limitPct}% limit`)}
        className="relative mt-3 h-1 w-full rounded-full bg-track"
      >
        <div
          className="h-full origin-left rounded-full bg-[var(--dr-aqua)] motion-safe:transition-transform motion-safe:duration-500 rtl:origin-right"
          style={{ transform: `scaleX(${levelPct / 100})` }}
        />
        {limitPct < 100 && (
          <span
            aria-hidden="true"
            title={tr(`الحد المستهدف ${limitPct}%`, `Target limit ${limitPct}%`)}
            className="absolute -top-1 -bottom-1 w-px bg-[#eef1f4]/70 sun:bg-[#0b0d10]/60"
            style={{ insetInlineStart: `${limitPct}%` }}
          />
        )}
      </div>
    </section>
  );
};
