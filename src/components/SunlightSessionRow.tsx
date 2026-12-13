import React from 'react';
import { Pencil, Volume2 } from 'lucide-react';
import { playSunlightChime } from '../engines/audioEngine';
import type { SunlightSessionId, SunlightSettings } from '../types/dayrhythm';
import type { SunlightZoneBounds } from '../engines/sunlightEngine';
import { ScrubTrack } from './ui/scrub/ScrubTrack';
import { GlassSwitch } from './ui/GlassSwitch';
import { haptic } from '../services/hapticBridge';
import { buildZoneGradient } from './sunlightSettingsConfig';

interface SunlightSessionRowProps {
  id: SunlightSessionId;
  cfg: SunlightSettings['sessions'][SunlightSessionId];
  zones: SunlightZoneBounds;
  isEditingText: boolean;
  onToggleEditText: () => void;
  onUpdate: (patch: Partial<SunlightSettings['sessions'][SunlightSessionId]>) => void;
}

export const SunlightSessionRow: React.FC<SunlightSessionRowProps> = ({
  id,
  cfg,
  zones,
  isEditingText,
  onToggleEditText,
  onUpdate,
}) => {
  const clampedCustom = Math.max(zones.minUseful, Math.min(zones.maxSafe, Math.round(cfg.customMinutes)));

  return (
    <div className="py-3 space-y-2 text-start">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base leading-normal shrink-0" aria-hidden="true">
            {cfg.emoji}
          </span>
          <div className="min-w-0">
            <div className="font-semibold text-[var(--text-primary)] truncate">{cfg.labelAr}</div>
            <div className="text-xs text-[var(--text-muted)] truncate">{cfg.descAr}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => playSunlightChime(id)}
            aria-label={`تجربة صوت ${cfg.labelAr}`}
            title="تجربة الصوت"
            className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:text-[var(--dr-aqua)] hover:border-[var(--dr-aqua)]/40 text-xs inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Volume2 strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>تجربة</span>
          </button>

          <button
            type="button"
            onClick={onToggleEditText}
            aria-label={`تعديل نص ${cfg.labelAr}`}
            aria-pressed={isEditingText}
            title="تعديل العنوان والوصف"
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border cursor-pointer transition-colors ${
              isEditingText
                ? 'border-[var(--dr-aqua)]/50 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
                : 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Pencil strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={cfg.autoDuration}
            disabled={!cfg.enabled}
            onClick={() => onUpdate({ autoDuration: !cfg.autoDuration })}
            className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors disabled:opacity-40 ${
              cfg.autoDuration
                ? 'border-emerald-400/45 bg-emerald-400/12 text-emerald-300'
                : 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            تلقائي
          </button>

          <GlassSwitch
            checked={cfg.enabled}
            onChange={(next) => onUpdate({ enabled: next })}
            size="sm"
            ariaLabel={cfg.labelAr}
          />
        </div>
      </div>

      {isEditingText && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <input
            type="text"
            value={cfg.labelAr}
            onChange={(e) => onUpdate({ labelAr: e.target.value })}
            placeholder="العنوان"
            className="w-full min-h-[44px] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-start text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--dr-aqua)]"
          />
          <input
            type="text"
            value={cfg.descAr}
            onChange={(e) => onUpdate({ descAr: e.target.value })}
            placeholder="الوصف"
            className="w-full min-h-[44px] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-start text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--dr-aqua)]"
          />
        </div>
      )}

      {cfg.enabled && !cfg.autoDuration && (
        <div className="space-y-2 pt-1">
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
            <span className="text-amber-300">أدنى {zones.minUseful} د</span>
            <span className="text-emerald-300">مثالي {zones.optimal} د</span>
            <span className="text-sky-300">أقصى مفيد {zones.maxUseful} د</span>
            <span className="text-[var(--text-muted)]">آمن {zones.maxSafe} د</span>
          </div>
        </div>
      )}
    </div>
  );
};
