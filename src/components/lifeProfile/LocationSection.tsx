import React from 'react';
import { Compass, MapPin } from 'lucide-react';
import type { LifeProfile } from '../../types/dayrhythm';
import { getTimeZoneUtcOffsetHours } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsCard } from './SettingsCard';

export const LocationSection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  onDetectGpsLocation: () => Promise<void>;
  isDetectingGps: boolean;
}> = ({ draft, updateDraft, onDetectGpsLocation, isDetectingGps }) => {
  const utcOffset = getTimeZoneUtcOffsetHours(draft.currentTimeZone);
  return (
    <SettingsCard title="الموقع" Icon={Compass}>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-3 text-start">
        <div className="min-w-0 space-y-1">
          <div className="font-semibold text-[var(--text-primary)]">{draft.currentCityName}</div>
          <bdi dir="ltr" className="block font-mono-tabular text-[var(--text-muted)]">
            {draft.currentLat.toFixed(4)}, {draft.currentLng.toFixed(4)} · {draft.currentTimeZone} (UTC{utcOffset >= 0 ? '+' : ''}{utcOffset})
          </bdi>
        </div>
        <button
          type="button" onClick={() => void onDetectGpsLocation()} disabled={isDetectingGps}
          className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/40 text-[var(--dr-aqua)] font-semibold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
        >
          <MapPin strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          <span>{isDetectingGps ? 'جارٍ التحديد...' : 'تحديث الموقع'}</span>
        </button>
      </div>

      <div className="glass-card flex items-center justify-between gap-3 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 text-start">
        <span id="auto-location-sync-label" className="text-[var(--text-primary)] leading-relaxed">
          تحديث الموقع ومواقيت الصلاة تلقائياً عبر <bdi dir="ltr">GPS</bdi>
        </span>
        <GlassSwitch
          ariaLabelledBy="auto-location-sync-label"
          checked={draft.autoLocationSync}
          onChange={(checked) => {
            haptic('tick');
            updateDraft((p) => ({ ...p, autoLocationSync: checked }));
          }}
        />
      </div>
    </SettingsCard>
  );
};
