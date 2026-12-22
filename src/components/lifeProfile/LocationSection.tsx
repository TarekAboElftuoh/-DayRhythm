import React from 'react';
import { MapPin } from 'lucide-react';
import type { LifeProfile } from '../../types/dayrhythm';
import { getTimeZoneUtcOffsetHours } from '../../engines/prayerEngine';
import { haptic } from '../../services/hapticBridge';
import { GlassSwitch } from '../ui/GlassSwitch';
import { SettingsCard, settingsRow } from './SettingsCard';

export const LocationSection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  onDetectGpsLocation: () => Promise<void>;
  isDetectingGps: boolean;
}> = ({ draft, updateDraft, onDetectGpsLocation, isDetectingGps }) => {
  const utcOffset = getTimeZoneUtcOffsetHours(draft.currentTimeZone);
  return (
    <SettingsCard title="الموقع" topic="location">
      <div>
      <div className={`${settingsRow} flex-wrap text-start`}>
        <div className="min-w-0 space-y-1">
          <div className="dr-phone-body font-semibold text-ink">{draft.currentCityName}</div>
          <bdi dir="ltr" className="block font-mono-tabular text-[var(--text-muted)]">
            {draft.currentLat.toFixed(4)}, {draft.currentLng.toFixed(4)} · {draft.currentTimeZone} (UTC{utcOffset >= 0 ? '+' : ''}{utcOffset})
          </bdi>
        </div>
        <button
          type="button" onClick={() => void onDetectGpsLocation()} disabled={isDetectingGps}
          className="dr-press min-h-[44px] px-3 py-2 rounded-xl bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/40 text-[var(--dr-aqua)] dr-phone-meta font-semibold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
        >
          <MapPin strokeWidth={1.75} className="w-4 h-4 shrink-0" />
          <span>{isDetectingGps ? 'جارٍ التحديد...' : 'تحديث الموقع'}</span>
        </button>
      </div>

      <div className={`${settingsRow} text-start`}>
        <span id="auto-location-sync-label" className="text-ink leading-relaxed">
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
      </div>
    </SettingsCard>
  );
};
