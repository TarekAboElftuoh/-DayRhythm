import React from 'react';
import { SettingsCard } from '../../lifeProfile/SettingsCard';
import { useAiPacks, type UseAiPacksResult } from '../../../hooks/useAiPacks';
import { VoiceCalibrationEntry } from '../../ai/VoiceCalibrationSheet';
import { AiPackRow } from './AiPackRow';
import { buildDefaultStatus, formatBytes, HOST_COPY, PACK_CATALOG } from './packCopy';
import { VoiceprintCard } from './VoiceprintCard';

export interface LocalAiSectionViewProps {
  model: UseAiPacksResult;
}

/** Pure view for Local AI & Downloads so tests can render every host and pack state directly. */
export const LocalAiSectionView: React.FC<LocalAiSectionViewProps> = ({ model }) => {
  const {
    hostStatus,
    platform,
    freeDiskBytes,
    usedBytes,
    packs,
    allowMetered,
    setAllowMetered,
    download,
    pause,
    resume,
    verify,
    remove,
  } = model;

  return (
    <SettingsCard title={HOST_COPY.title} topic="localAi">
      {hostStatus === 'loading' && (
        <p className="py-3 text-xs text-[var(--text-muted)]" aria-live="polite">
          {HOST_COPY.loading}
        </p>
      )}

      {hostStatus === 'browser' && (
        <p className="py-3 text-xs text-[var(--text-muted)]">{HOST_COPY.browserOnly}</p>
      )}

      {hostStatus === 'outdated' && (
        <p className="py-3 text-xs font-medium text-amber-400">{HOST_COPY.outdatedNative}</p>
      )}

      {hostStatus === 'ready' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 py-2 text-xs">
            <span className="text-[var(--text-muted)]">
              {HOST_COPY.usedLabel}{' '}
              <bdi dir="ltr" className="font-mono font-semibold text-ink">
                {formatBytes(usedBytes)}
              </bdi>
            </span>
            {freeDiskBytes !== null && (
              <span className="text-[var(--text-muted)]">
                {HOST_COPY.freeLabel}{' '}
                <bdi dir="ltr" className="font-mono font-semibold text-ink">
                  {formatBytes(freeDiskBytes)}
                </bdi>
              </span>
            )}
          </div>

          {platform === 'android' && (
            <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-hairline px-3 py-2">
              <span className="text-xs text-ink">{HOST_COPY.allowMetered}</span>
              <input
                type="checkbox"
                checked={allowMetered}
                onChange={(e) => setAllowMetered(e.target.checked)}
                className="h-4 w-4 accent-[var(--dr-aqua)]"
              />
            </label>
          )}

          <div>
            {PACK_CATALOG.map((meta) => (
              <AiPackRow
                key={meta.packId}
                meta={meta}
                status={packs[meta.packId] ?? buildDefaultStatus(meta)}
                onDownload={download}
                onPause={pause}
                onResume={resume}
                onVerify={verify}
                onDelete={remove}
              />
            ))}
          </div>

          <VoiceprintCard voicePackReady={packs['voice-owner']?.state === 'ready'} />

          <VoiceCalibrationEntry canExport={platform !== 'android'} />
        </div>
      )}
    </SettingsCard>
  );
};

/** Settings section for Local AI model downloads (state stays local so Home never re-renders). */
export const LocalAiSection: React.FC = () => {
  const model = useAiPacks();
  return <LocalAiSectionView model={model} />;
};
