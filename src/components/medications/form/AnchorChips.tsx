import React, { useMemo } from 'react';
import { BedDouble, Moon, Sunrise, Sun, Utensils } from 'lucide-react';
import type { AppLanguage, PrayerTimeItem } from '../../../types/dayrhythm';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { haptic } from '../../../services/hapticBridge';
import { minToT24, resolveRelease, t24ToMin, type MedLockedInterval } from '../../dashboard/medLockedAnchors';

const DAY_MIN = 1440;
const STEP = 5;

const snap5 = (min: number): number => {
  const wrapped = ((Math.round(min / STEP) * STEP) % DAY_MIN + DAY_MIN) % DAY_MIN;
  return Math.min(1435, wrapped);
};

interface ResolvedAnchor {
  id: string;
  labelAr: string;
  time24: string;
  Icon: React.ComponentType<{ strokeWidth?: number; className?: string }>;
}

const MEAL_DEFS = [
  { id: 'breakfast', labelAr: 'فطار', baseMin: 8 * 60, Icon: Sunrise },
  { id: 'lunch', labelAr: 'غداء', baseMin: 14 * 60, Icon: Utensils },
  { id: 'dinner', labelAr: 'عشاء', baseMin: 20 * 60, Icon: Moon },
  { id: 'sleep', labelAr: 'نوم', baseMin: 22 * 60 + 30, Icon: BedDouble },
] as const;

const PRAYER_OFFSETS = [
  { id: 'after-fajr', prayerId: 'fajr', offsetMin: 20, labelAr: 'بعد الفجر', Icon: Sunrise },
  { id: 'after-dhuhr', prayerId: 'dhuhr', offsetMin: 20, labelAr: 'بعد الظهر', Icon: Sun },
  { id: 'after-maghrib', prayerId: 'maghrib', offsetMin: 15, labelAr: 'بعد المغرب', Icon: Moon },
  { id: 'after-isha', prayerId: 'isha', offsetMin: 15, labelAr: 'بعد العشاء', Icon: Moon },
] as const;

export interface AnchorChipsProps {
  prayers: readonly PrayerTimeItem[];
  selectedTimes24: readonly string[];
  locked?: readonly MedLockedInterval[];
  language?: AppLanguage;
  onSelectAnchor: (time24: string, anchorId: string) => void;
  className?: string;
}

/**
 * Meal and prayer-relative anchor chips showing the resolved 12h time each chip saves.
 * Reads `prayers` strictly read-only (never mutates `adhanMinutes`).
 */
export const AnchorChips: React.FC<AnchorChipsProps> = ({
  prayers,
  selectedTimes24,
  locked = [],
  language = 'ar',
  onSelectAnchor,
  className = '',
}) => {
  const anchors = useMemo<ResolvedAnchor[]>(() => {
    const resolveMin = (rawMin: number): string => {
      const snapped = snap5(rawMin);
      const safeMin = locked.length > 0 ? resolveRelease(snapped, [...locked]) : snapped;
      return minToT24(safeMin);
    };

    const meals: ResolvedAnchor[] = MEAL_DEFS.map((m) => ({
      id: m.id,
      labelAr: m.labelAr,
      time24: resolveMin(m.baseMin),
      Icon: m.Icon,
    }));

    const prayerAnchors: ResolvedAnchor[] = [];
    for (const def of PRAYER_OFFSETS) {
      const prayer = prayers.find((p) => p.id === def.prayerId);
      if (!prayer) continue;
      // Read-only access to prayer.adhanMinutes
      const targetMin = prayer.adhanMinutes + def.offsetMin;
      const t24 = resolveMin(targetMin);
      if (t24ToMin(t24) !== null) {
        prayerAnchors.push({
          id: def.id,
          labelAr: def.labelAr,
          time24: t24,
          Icon: def.Icon,
        });
      }
    }

    return [...meals, ...prayerAnchors];
  }, [prayers, locked]);

  return (
    <div dir="rtl" className={`flex flex-wrap gap-2 ${className}`.trim()}>
      {anchors.map(({ id, labelAr, time24, Icon }) => {
        const active = selectedTimes24.includes(time24);
        const timeLabel = formatTime24To12h(time24, language);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => {
              haptic('tick');
              onSelectAnchor(time24, id);
            }}
            className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
              active
                ? 'border-[#7FFFD4]/60 bg-[#7FFFD4]/15 text-[#7FFFD4] [html.theme-sun_&]:border-[#0a7a61]/60 [html.theme-sun_&]:bg-[#0a7a61]/15 [html.theme-sun_&]:text-[#0a7a61] font-semibold'
                : 'border-white/10 bg-black/60 text-zinc-200 hover:border-[#7FFFD4]/40 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.03] [html.theme-sun_&]:text-zinc-800 [html.theme-sun_&]:hover:border-[#0a7a61]/40'
            }`}
          >
            <Icon strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0" />
            <span>{labelAr}</span>
            <bdi
              dir="ltr"
              className={`font-mono-tabular text-[11px] ${
                active
                  ? 'text-[#7FFFD4] [html.theme-sun_&]:text-[#0a7a61]'
                  : 'text-zinc-400 [html.theme-sun_&]:text-zinc-600'
              }`}
            >
              {timeLabel}
            </bdi>
          </button>
        );
      })}
    </div>
  );
};
