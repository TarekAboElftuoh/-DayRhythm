import React, { useState } from 'react';
import type { AiPackStatus } from '../../../ai/native/aiBridgeTypes';
import { ConfirmFooter } from '../../ui/ConfirmFooter';
import { GlassButton } from '../../ui/GlassButton';
import { AiPackProgress } from './AiPackProgress';
import { formatBytes, HOST_COPY, type PackDisplayMeta } from './packCopy';

export interface AiPackRowProps {
  meta: PackDisplayMeta;
  status: AiPackStatus;
  onDownload: (packId: string, overrideMetered?: boolean) => void;
  onPause: (packId: string) => void;
  onResume: (packId: string, overrideMetered?: boolean) => void;
  onVerify: (packId: string) => void;
  onDelete: (packId: string) => void;
}

/** Single model pack row with fixed minimum height so state transitions never jump. */
export const AiPackRow: React.FC<AiPackRowProps> = ({
  meta,
  status,
  onDownload,
  onPause,
  onResume,
  onVerify,
  onDelete,
}) => {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const displayBytes =
    status.installedBytes > 0 ? status.installedBytes : status.bytesTotal > 0 ? status.bytesTotal : meta.defaultBytes;

  const handleConfirmDelete = () => {
    setConfirmingDelete(false);
    onDelete(meta.packId);
  };

  return (
    <div
      data-pack-id={meta.packId}
      data-pack-state={meta.comingSoon ? 'coming-soon' : status.state}
      className="min-h-[84px] flex flex-col justify-center gap-2 border-b border-hairline py-2.5 last:border-b-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span className="dr-phone-body text-xs font-semibold text-ink">{meta.label}</span>
            {!meta.comingSoon && displayBytes > 0 && (
              <bdi dir="ltr" className="font-mono text-[11px] text-[var(--text-muted)]">
                {formatBytes(displayBytes, meta.packId)}
              </bdi>
            )}
          </div>
          <AiPackProgress status={status} comingSoon={meta.comingSoon} />
        </div>

        {!meta.comingSoon && !confirmingDelete && (
          <div className="flex shrink-0 items-center gap-1.5">
            {status.state === 'absent' && (
              <GlassButton size="sm" variant="primary" onClick={() => onDownload(meta.packId)}>
                تنزيل
              </GlassButton>
            )}

            {(status.state === 'queued' || status.state === 'downloading') && (
              <>
                <GlassButton size="sm" variant="default" onClick={() => onPause(meta.packId)}>
                  إيقاف مؤقت
                </GlassButton>
                <GlassButton size="sm" variant="ghost" onClick={() => onDelete(meta.packId)}>
                  إلغاء
                </GlassButton>
              </>
            )}

            {status.state === 'paused' && (
              <>
                <GlassButton size="sm" variant="primary" onClick={() => onResume(meta.packId)}>
                  استكمال
                </GlassButton>
                <GlassButton size="sm" variant="danger" onClick={() => onDelete(meta.packId)}>
                  حذف
                </GlassButton>
              </>
            )}

            {status.state === 'ready' && (
              <>
                <GlassButton size="sm" variant="default" onClick={() => onVerify(meta.packId)}>
                  فحص
                </GlassButton>
                <GlassButton size="sm" variant="danger" onClick={() => setConfirmingDelete(true)}>
                  حذف
                </GlassButton>
              </>
            )}

            {status.state === 'corrupt' && (
              <>
                <GlassButton size="sm" variant="primary" onClick={() => onDownload(meta.packId)}>
                  إعادة التنزيل
                </GlassButton>
                <GlassButton size="sm" variant="danger" onClick={() => onDelete(meta.packId)}>
                  حذف
                </GlassButton>
              </>
            )}

            {status.state === 'error' && (
              <>
                <GlassButton
                  size="sm"
                  variant="primary"
                  onClick={() => onDownload(meta.packId, status.errorCode === 'metered_blocked' ? true : undefined)}
                >
                  حاول تاني
                </GlassButton>
                <GlassButton size="sm" variant="danger" onClick={() => onDelete(meta.packId)}>
                  حذف
                </GlassButton>
              </>
            )}
          </div>
        )}
      </div>

      {confirmingDelete && (
        <div className="rounded-xl border border-hairline bg-[var(--bg-surface)] p-2.5 space-y-2">
          <p className="text-xs text-ink">
            {HOST_COPY.confirmDeleteTitle} ستتحرر{' '}
            <bdi dir="ltr" className="font-mono font-semibold">
              {formatBytes(displayBytes, meta.packId)}
            </bdi>
          </p>
          <ConfirmFooter
            onCancel={() => setConfirmingDelete(false)}
            onConfirm={handleConfirmDelete}
            tone="danger"
            labels={{ idle: HOST_COPY.confirmDeleteVerb, pending: HOST_COPY.confirmDeletePending }}
          />
        </div>
      )}
    </div>
  );
};
