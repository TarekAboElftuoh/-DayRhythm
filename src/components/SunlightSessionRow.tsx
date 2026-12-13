import React from 'react';
import { ChevronDown, Sun, Sunrise, Sunset, Volume2 } from 'lucide-react';
import { playSunlightChime } from '../engines/audioEngine';
import type { SunlightSessionId, SunlightSettings } from '../types/dayrhythm';
import type { SunlightZoneBounds } from '../engines/sunlightEngine';
import { ScrubTrack } from './ui/scrub/ScrubTrack';
import { GlassSwitch } from './ui/GlassSwitch';
import { haptic } from '../services/hapticBridge';
import { buildZoneGradient } from './sunlightSettingsConfig';

const SESSION_ICONS: Record<SunlightSessionId, React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>> = {
  morning: Sunrise,
  noon: Sun,
  evening: Sunset,
};

interface SunlightSessionRowProps {
  id: SunlightSessionId;
  cfg: SunlightSettings['sessions'][SunlightSessionId];
  zones: SunlightZoneBounds;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onUpdate: (patch: Partial<SunlightSettings['sessions'][SunlightSessionId]>) => void;
}

export const SunlightSessionRow: React.FC<SunlightSessionRowProps> = ({
  id,
  cfg,
  zones,
  isExpanded,
  onToggleExpand,
  onUpdate,
}) => {
  const clampedCustom = Math.max(zones.minUseful, Math.min(zones.maxSafe, Math.round(cfg.customMinutes)));
  const SessionIcon = SESSION_ICONS[id];
  const autoSwitchId = `sunlight-auto-${id}`;
  const autoLabelId = `sunlight-auto-label-${id}`;

  return (
    <div className="py-2 space-y-2 text-start">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
          className="min-h-[44px] flex-1 min-w-0 flex items-center justify-between gap-2 rounded-xl py-2 text-start cursor-pointer transition-colors hover:text-[var(--dr-aqua)]"
        >
          <span className="flex items-center gap-2 min-w-0">
            <SessionIcon
              strokeWidth={1.75}
              className="w-4 h-4 shrink-0 text-amber-300 [html.theme-sun_&]:text-amber-700"
              aria-hidden="true"
            />
            <span className="min-w-0">
              <span className="block font-semibold text-[var(--text-primary)] truncate">{cfg.labelAr}</span>
              <span className="block text-xs text-[var(--text-muted)] truncate">{cfg.descAr}</span>
            </span>
          </span>

          <span className="flex items-center gap-2 shrink-0">
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {cfg.autoDuration ? 'تلقائي' : `${clampedCustom} د`}
            </span>
            <ChevronDown
              strokeWidth={1.75}
              className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        <GlassSwitch
          checked={cfg.enabled}
          onChange={(next) => {
            haptic('tick');
            onUpdate({ enabled: next });
          }}
          size="sm"
          ariaLabel={cfg.labelAr}
        />
      </div>

      {isExpanded && (
        <div className="space-y-3 pb-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={autoSwitchId}
              className={`glass-card flex flex-1 min-h-[44px] items-center justify-between gap-3 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-2 text-start ${
                cfg.enabled ? 'cursor-pointer' : 'opacity-50'
              }`}
            >
              <span id={autoLabelId} className="text-xs font-semibold text-[var(--text-primary)]">
                مدة تلقائية حسب الشمس
              </span>
              <GlassSwitch
                id={autoSwitchId}
                ariaLabelledBy={autoLabelId}
                checked={cfg.autoDuration}
                disabled={!cfg.enabled}
                size="sm"
                onChange={(next) => {
                  haptic('tick');
                  onUpdate({ autoDuration: next });
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => playSunlightChime(id)}
              aria-label={`تجربة صوت ${cfg.labelAr}`}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:text-[var(--dr-aqua)] hover:border-[var(--dr-aqua)]/40 text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors shrink-0"
            >
              <Volume2 strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>تجربة الصوت</span>
            </button>
          </div>

          {cfg.enabled && !cfg.autoDuration && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--text-muted)]">المدة المخصصة</span>
                <span className="font-mono-tabular font-semibold text-[var(--dr-aqua)]">
                  {clampedCustom} د
                </span>
              </div>

              <div dir="ltr" className="relative flex items-center h-11">
                <div
                  className="w-full h-2 rounded-full border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)]"
                  style={{ background: buildZoneGradient(zones) }}
                  aria-hidden="true"
                />
                <ScrubTrack
                  value={clampedCustom}
                  min={zones.minUseful}
                  max={zones.maxSafe}
                  step={1}
                  onChange={(m) => {
                    haptic('tick');
                    onUpdate({ customMinutes: m });
                  }}
                  aria-label={`مدة ${cfg.labelAr} بالدقائق`}
                  className="absolute inset-0 h-full w-full !border-0 !bg-transparent"
                />
                <div
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-[var(--dr-aqua)] border-2 border-[var(--bg-canvas)] shadow"
                  style={{
                    left: `${((clampedCustom - zones.minUseful) / Math.max(1, zones.maxSafe - zones.minUseful)) * 100}%`,
                  }}
                  aria-hidden="true"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
                <span className="text-amber-300 [html.theme-sun_&]:text-amber-700">أدنى {zones.minUseful} د</span>
                <span className="text-emerald-300 [html.theme-sun_&]:text-emerald-700">مثالي {zones.optimal} د</span>
                <span className="text-sky-300 [html.theme-sun_&]:text-sky-700">أقصى مفيد {zones.maxUseful} د</span>
                <span className="text-[var(--text-muted)]">آمن {zones.maxSafe} د</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={cfg.labelAr}
              onChange={(e) => onUpdate({ labelAr: e.target.value })}
              placeholder="العنوان"
              aria-label={`عنوان ${cfg.labelAr}`}
              className="w-full min-h-[44px] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-start text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--dr-aqua)]"
            />
            <input
              type="text"
              value={cfg.descAr}
              onChange={(e) => onUpdate({ descAr: e.target.value })}
              placeholder="الوصف"
              aria-label={`وصف ${cfg.labelAr}`}
              className="w-full min-h-[44px] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-start text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--dr-aqua)]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
