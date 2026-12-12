import React from 'react';
import { Clock, History, PackageCheck } from 'lucide-react';
import { formatMinutes12h, getNowMinutesInTimeZone } from '../../../engines/prayerEngine';
import {
  isDoseBeforeEarliestSafe,
  type MedicationRefillAlertState,
} from '../../../engines/rhythm/medicationSafety';
import type { MedicationDoseLedgerEntry } from '../../../types/rhythm/waveOne';

export interface MedSafetyViewModel {
  earliestSafeDoseAtMs?: number;
  minimumDoseIntervalMinutes?: number | null;
  refillAlert: MedicationRefillAlertState;
  ledgerEntries: ReadonlyArray<MedicationDoseLedgerEntry>;
  timeZone?: string;
}

function formatEpochTime12Ar(epochMs: number, timeZone: string): string {
  const min = getNowMinutesInTimeZone(timeZone, new Date(epochMs));
  return formatMinutes12h(min, 'ar');
}

function formatLedgerDateShort(dateKey: string): string {
  const parts = dateKey.split('-');
  return parts.length === 3 ? `${Number(parts[2])}/${Number(parts[1])}` : dateKey;
}

/**
 * Calm, compact RTL Arabic safety details rendered inside the expanded medication drawer only:
 * earliest safe dose line (only when user spacing is set), 5-day refill badge, and timestamped dose ledger.
 */
export const MedSafetyDetails: React.FC<{ safety: MedSafetyViewModel }> = ({ safety }) => {
  const tz = safety.timeZone || 'Africa/Cairo';
  const showEarliestSafe =
    typeof safety.minimumDoseIntervalMinutes === 'number' &&
    safety.minimumDoseIntervalMinutes > 0 &&
    typeof safety.earliestSafeDoseAtMs === 'number';
  const showRefillBadge = safety.refillAlert.shouldAlert;
  const recentLedger = safety.ledgerEntries.slice(0, 4);
  const showLedger = recentLedger.length > 0;

  if (!showEarliestSafe && !showRefillBadge && !showLedger) return null;

  const isEarlyNow = showEarliestSafe && isDoseBeforeEarliestSafe(Date.now(), safety.earliestSafeDoseAtMs);
  const daysLeftRounded = Math.max(0, Math.ceil(safety.refillAlert.daysLeft));

  return (
    <div dir="rtl" className="flex flex-col gap-2 [letter-spacing:0]">
      {showEarliestSafe && safety.earliestSafeDoseAtMs !== undefined && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            isEarlyNow
              ? 'border-amber-400/35 bg-[#09090B] text-amber-200 [html.theme-sun_&]:border-amber-700/35 [html.theme-sun_&]:bg-[#FFFFFF] [html.theme-sun_&]:text-amber-900'
              : 'border-[#7FFFD4]/25 bg-[#09090B] text-zinc-200 [html.theme-sun_&]:border-[#0A7A61]/25 [html.theme-sun_&]:bg-[#FFFFFF] [html.theme-sun_&]:text-zinc-800'
          }`}
        >
          <span className="flex items-center gap-1.5 font-medium">
            <Clock
              className={`h-3.5 w-3.5 shrink-0 ${
                isEarlyNow ? 'text-amber-300 [html.theme-sun_&]:text-amber-700' : 'text-[#7FFFD4] [html.theme-sun_&]:text-[#0A7A61]'
              }`}
              aria-hidden="true"
            />
            <span>أقرب جرعة آمنة</span>
          </span>
          <bdi dir="ltr" className="font-mono-tabular font-semibold">
            {formatEpochTime12Ar(safety.earliestSafeDoseAtMs, tz)}
          </bdi>
        </div>
      )}

      {showRefillBadge && (
        <div
          role="status"
          className={`inline-flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
            safety.refillAlert.urgency === 'empty'
              ? 'border-rose-500/40 bg-[#09090B] text-rose-300 [html.theme-sun_&]:border-rose-700/35 [html.theme-sun_&]:bg-[#FFFFFF] [html.theme-sun_&]:text-rose-800'
              : 'border-amber-400/35 bg-[#09090B] text-amber-200 [html.theme-sun_&]:border-amber-700/35 [html.theme-sun_&]:bg-[#FFFFFF] [html.theme-sun_&]:text-amber-900'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <PackageCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {safety.refillAlert.urgency === 'empty'
                ? 'نفد المخزون — يلزم إعادة تعبئة'
                : `إعادة تعبئة خلال ${safety.refillAlert.thresholdDays} أيام`}
            </span>
          </span>
          <span className="font-mono-tabular">
            <bdi dir="ltr">{safety.refillAlert.remainingDoses}</bdi> جرعة
            {safety.refillAlert.urgency !== 'empty' && (
              <> · <bdi dir="ltr">{daysLeftRounded}</bdi> ي</>
            )}
          </span>
        </div>
      )}

      {showLedger && (
        <div className="rounded-xl border border-white/10 bg-[#000000] px-3 py-2 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-[#eef1f4]">
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 [html.theme-sun_&]:text-zinc-600">
            <History className="h-3.5 w-3.5 shrink-0 text-[#7FFFD4] [html.theme-sun_&]:text-[#0A7A61]" aria-hidden="true" />
            <span>سجل الجرعات الفعلي</span>
          </div>
          <ul className="space-y-1">
            {recentLedger.map((entry) => (
              <li
                key={`${entry.dateKey}|${entry.doseKey}|${entry.takenAtMs}`}
                className="flex items-center justify-between gap-2 text-xs text-zinc-300 [html.theme-sun_&]:text-zinc-800"
              >
                <span className="text-zinc-400 [html.theme-sun_&]:text-zinc-600">
                  <bdi dir="ltr" className="font-mono-tabular">{formatLedgerDateShort(entry.dateKey)}</bdi>
                </span>
                <bdi dir="ltr" className="font-mono-tabular font-medium text-[#7FFFD4] [html.theme-sun_&]:text-[#0A7A61]">
                  {formatEpochTime12Ar(entry.takenAtMs, tz)}
                </bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
