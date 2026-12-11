import React from 'react';
import { Compass, MapPin } from 'lucide-react';
import type { LifeProfile } from '../../types/dayrhythm';
import { getTimeZoneUtcOffsetHours } from '../../engines/prayerEngine';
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
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-black/30 px-3 py-2">
        <span className="text-zinc-200">
          <strong className="text-white">{draft.currentCityName}</strong>
          <span className="mx-2 font-mono-tabular text-zinc-400">
            {draft.currentLat.toFixed(4)}, {draft.currentLng.toFixed(4)} · {draft.currentTimeZone} (UTC{utcOffset >= 0 ? '+' : ''}{utcOffset})
          </span>
        </span>
        <button
          type="button" onClick={() => void onDetectGpsLocation()} disabled={isDetectingGps}
          className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/40 text-[var(--dr-aqua)] font-semibold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <MapPin strokeWidth={1.75} className="w-4 h-4" />
          <span>{isDetectingGps ? 'جارٍ الكشف...' : 'تحديث الموقع الآن'}</span>
        </button>
      </div>

      <label className="flex items-center justify-between gap-3 cursor-pointer">
        <span className="text-zinc-300">تتبّع التحرك تلقائياً عبر GPS (بدون إنترنت) لتحديث الصلاة والشروق والغروب فور تغيّر مكانك</span>
        <input
          type="checkbox" checked={draft.autoLocationSync}
          onChange={(e) => updateDraft((p) => ({ ...p, autoLocationSync: e.target.checked }))}
          className="w-4 h-4 accent-[var(--dr-aqua)]"
        />
      </label>
    </SettingsCard>
  );
};
