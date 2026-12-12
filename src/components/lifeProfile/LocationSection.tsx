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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2">
        <span className="text-zinc-200">
          <strong className="text-[var(--text-primary)]">{draft.currentCityName}</strong>
          <bdi dir="ltr" className="mx-2 font-mono-tabular text-zinc-400">
            {draft.currentLat.toFixed(4)}, {draft.currentLng.toFixed(4)} · {draft.currentTimeZone} (UTC{utcOffset >= 0 ? '+' : ''}{utcOffset})
          </bdi>
        </span>
        <button
          type="button" onClick={() => void onDetectGpsLocation()} disabled={isDetectingGps}
          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/40 text-[var(--dr-aqua)] font-semibold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
        >
          <MapPin strokeWidth={1.75} className="w-4 h-4" />
          <span>{isDetectingGps ? 'جارٍ الكشف...' : 'تحديث الموقع الآن'}</span>
        </button>
      </div>

      <div className="glass-card flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3">
        <span id="auto-location-sync-label" className="text-zinc-300 leading-relaxed">
          تتبّع التحرك تلقائياً عبر <bdi dir="ltr">GPS</bdi> (بدون إنترنت) لتحديث الصلاة والشروق والغروب فور تغيّر مكانك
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
