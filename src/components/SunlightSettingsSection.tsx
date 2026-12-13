import React, { useState } from 'react';
import {
  DEFAULT_SUNLIGHT_SETTINGS,
  type SunlightSessionId,
  type SunlightSettings,
} from '../types/dayrhythm';
import { NumberScrub } from './ui/scrub/NumberScrub';
import { haptic } from '../services/hapticBridge';
import { SunlightHeaderControls } from './SunlightHeaderControls';
import { SunlightSessionRow } from './SunlightSessionRow';
import {
  EXPOSURE_OPTIONS,
  SESSION_ORDER,
  SESSION_ZONES,
  SKIN_TONE_OPTIONS,
} from './sunlightSettingsConfig';

interface SunlightSettingsSectionProps {
  settings: SunlightSettings;
  onChange: (next: SunlightSettings) => void;
}

export const SunlightSettingsSection: React.FC<SunlightSettingsSectionProps> = ({
  settings,
  onChange,
}) => {
  const [editingTextId, setEditingTextId] = useState<SunlightSessionId | null>(null);

  const updateSession = (
    id: SunlightSessionId,
    patch: Partial<SunlightSettings['sessions'][SunlightSessionId]>
  ) => {
    const prevCfg = settings.sessions[id] ?? DEFAULT_SUNLIGHT_SETTINGS.sessions[id];
    onChange({
      ...settings,
      sessions: {
        ...settings.sessions,
        [id]: {
          ...prevCfg,
          ...patch,
        },
      },
    });
  };

  const pillClass = (active: boolean) =>
    `min-h-[44px] py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
      active
        ? 'border-[var(--dr-aqua)]/55 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]'
        : 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <section
      dir="rtl"
      className="rounded-2xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] p-4 space-y-3 text-xs text-start"
    >
      <SunlightHeaderControls
        enabled={settings.enabled}
        onToggle={() => onChange({ ...settings, enabled: !settings.enabled })}
      />

      {settings.enabled && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <span className="text-[var(--text-muted)] block">التذكير قبل الجلسة (د)</span>
              <NumberScrub
                label="التذكير قبل الجلسة"
                value={settings.leadMinutes}
                min={0}
                max={15}
                step={1}
                unit="د"
                onChange={(val) => {
                  haptic('tick');
                  onChange({ ...settings, leadMinutes: val });
                }}
              />
            </div>

            <div className="space-y-1">
              <span className="text-[var(--text-muted)] block">لون البشرة</span>
              <div className="grid grid-cols-3 gap-1">
                {SKIN_TONE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={settings.skinTone === opt.value}
                    onClick={() => onChange({ ...settings, skinTone: opt.value })}
                    className={pillClass(settings.skinTone === opt.value)}
                  >
                    {opt.labelAr}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[var(--text-muted)] block">نمط التعرّض</span>
              <div className="grid grid-cols-3 gap-1">
                {EXPOSURE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={settings.exposureMode === opt.value}
                    onClick={() => onChange({ ...settings, exposureMode: opt.value })}
                    className={pillClass(settings.exposureMode === opt.value)}
                  >
                    {opt.labelAr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="divide-y divide-[var(--dr-hairline)] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3">
            {SESSION_ORDER.map((id) => (
              <SunlightSessionRow
                key={id}
                id={id}
                cfg={settings.sessions[id] ?? DEFAULT_SUNLIGHT_SETTINGS.sessions[id]}
                zones={SESSION_ZONES[id]}
                isEditingText={editingTextId === id}
                onToggleEditText={() => setEditingTextId(editingTextId === id ? null : id)}
                onUpdate={(patch) => updateSession(id, patch)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
