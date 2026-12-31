import React, { useRef, useState } from 'react';
import { TriangleAlert, Check, Cloud, Download, ExternalLink, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import { useSyncStatus } from '../../app/stores/syncStatusStore';
import { getDriveApiStatus } from '../../services/googleDriveStorage';
import { SyncDiagnosticsButton } from './SyncDiagnosticsButton';
import { RestoreConfirmCard, describeBackup } from './RestoreConfirmCard';
import { SaveStatusLine } from './SaveStatusLine';
import { checkBackupFile } from '../../hooks/backupExportHelper';
import type { RestoreMode } from '../../hooks/backupRestoreMerge';

export const CloudBackupSection: React.FC<{
  calendarConnected: boolean;
  onSyncGoogleDriveNow?: () => Promise<boolean>;
  onExportBackupJson?: () => boolean | Promise<boolean> | void;
  onImportBackupJson?: (rawText: string, mode?: RestoreMode) => Promise<{ ok: boolean; summaryAr: string }>;
}> = ({
  calendarConnected,
  onSyncGoogleDriveNow,
  onExportBackupJson,
  onImportBackupJson,
}) => {
  const googleDriveSynced = useSyncStatus((s) => s.googleDriveSynced);
  const isSyncingGoogleDrive = useSyncStatus((s) => s.isSyncingGoogleDrive);
  const [backupStatus, setBackupStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [driveSyncNotice, setDriveSyncNotice] = useState<string | null>(null);
  const [driveEnableUrl, setDriveEnableUrl] = useState<string | null>(null);
  const [isSyncingDriveLocal, setIsSyncingDriveLocal] = useState(false);
  const [pendingRestoreFile, setPendingRestoreFile] = useState<{ fileName: string; rawText: string; previewSummary: string } | null>(null);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupStatus(null);
    const reader = new FileReader();
    reader.onload = () => {
      const rawText = typeof reader.result === 'string' ? reader.result : '';
      const check = checkBackupFile(rawText);
      if (!check.ok) {
        setBackupStatus({ tone: 'error', text: check.reasonAr });
        setPendingRestoreFile(null);
        return;
      }
      setPendingRestoreFile({ fileName: file.name, rawText, previewSummary: describeBackup(check.payload) });
    };
    reader.readAsText(file);
  };

  const handleConfirmRestoreBackup = async (mode: RestoreMode) => {
    if (!pendingRestoreFile || !onImportBackupJson) return;
    setIsRestoringBackup(true);
    try {
      const res = await onImportBackupJson(pendingRestoreFile.rawText, mode);
      setBackupStatus({ tone: res.ok ? 'ok' : 'error', text: res.summaryAr.replace(/[✓.]+$/g, '').trim() });
      if (res.ok) setPendingRestoreFile(null);
    } finally {
      setIsRestoringBackup(false);
    }
  };

  return (
    <>
      <div className="pt-3 border-t border-hairline space-y-3 dr-phone-meta text-xs text-start">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="dr-phone-body font-semibold text-ink flex flex-wrap items-center gap-2">
              <Cloud strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
              <span>
                المزامنة السحابية (<bdi dir="ltr">Google Drive</bdi>)
              </span>
              {googleDriveSynced && (
                <span className="inline-flex items-center gap-1 dr-phone-meta text-xs px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 sun:text-emerald-700 font-semibold">
                  <Check strokeWidth={1.75} className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>متزامن</span>
                </span>
              )}
            </div>
            <p className="dr-phone-meta text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              حفظ مشفّر لبياناتك وإعداداتك في حساب <bdi dir="ltr">Google</bdi>
            </p>
          </div>
          <div className="flex items-center gap-2">
            {calendarConnected && onSyncGoogleDriveNow ? (
              <button
                type="button" disabled={isSyncingGoogleDrive || isSyncingDriveLocal}
                onClick={async () => {
                  setIsSyncingDriveLocal(true); setDriveSyncNotice(null); setDriveEnableUrl(null);
                  try {
                    const ok = await onSyncGoogleDriveNow();
                    if (!ok) {
                      const statusInfo = getDriveApiStatus();
                      if (statusInfo.status === 'service_disabled') {
                        setDriveSyncNotice('خدمة Google Drive API معطّلة — فعّلها من Google Cloud');
                        setDriveEnableUrl(statusInfo.enableUrl);
                      } else {
                        setDriveSyncNotice('تعذر رفع النسخة السحابية — تحقق من الاتصال ثم أعد المحاولة');
                      }
                    }
                  } finally { setIsSyncingDriveLocal(false); }
                }}
                className="dr-press min-h-[44px] px-3 py-2 rounded-xl border border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] dr-phone-meta text-xs font-semibold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <RefreshCw strokeWidth={1.75} className={`w-4 h-4 ${isSyncingGoogleDrive || isSyncingDriveLocal ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{isSyncingGoogleDrive || isSyncingDriveLocal ? 'جارٍ المزامنة...' : 'مزامنة الآن'}</span>
              </button>
            ) : (
              <span className="dr-phone-meta text-xs text-[var(--text-muted)]">
                {calendarConnected ? 'المزامنة التلقائية نشطة' : <>سجّل الدخول بـ <bdi dir="ltr">Google</bdi> لتفعيل المزامنة</>}
              </span>
            )}
          </div>
        </div>
        <SaveStatusLine />
        {driveSyncNotice && (
          <div className="dr-phone-meta text-xs text-ink bg-[var(--bg-surface)] border border-[var(--dr-aqua)]/30 rounded-xl p-3 space-y-2">
            <p className="flex items-start gap-2"><TriangleAlert aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-300 sun:text-amber-700" /><span>{driveSyncNotice}</span></p>
            {driveEnableUrl && (
              <div>
                <a href={driveEnableUrl} target="_blank" rel="noopener noreferrer" className="min-h-[44px] pointer-fine:sm:min-h-[36px] inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 sun:text-emerald-700 dr-phone-meta font-semibold text-xs hover:bg-emerald-500/30 transition-colors">
                  <span>تفعيل <bdi dir="ltr">Google Drive API</bdi></span>
                  <ExternalLink strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {(onExportBackupJson || onImportBackupJson) && (
        <div className="pt-3 border-t border-hairline space-y-3 dr-phone-meta text-xs text-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="dr-phone-body font-semibold text-ink flex items-center gap-2">
                <ShieldCheck strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
                <span>
                  النسخ الاحتياطي والاسترجاع (<bdi dir="ltr">JSON</bdi>)
                </span>
              </div>
              <p className="dr-phone-meta text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                تصدير واسترجاع بياناتك وتفضيلاتك في ملف محلي دون مفاتيح أو رموز وصول
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onExportBackupJson && (
                <button
                  type="button"
                  onClick={() => {
                    void Promise.resolve(onExportBackupJson()).then((ok) => {
                      setBackupStatus(
                        ok === false
                          ? { tone: 'error', text: 'تعذر تصدير النسخة الاحتياطية على هذا الجهاز' }
                          : { tone: 'ok', text: 'تم تنزيل النسخة الاحتياطية' },
                      );
                    });
                  }}
                  className="dr-press min-h-[44px] px-3 py-2 rounded-xl border border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] dr-phone-meta text-xs font-semibold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Download strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                  <span>تصدير نسخة</span>
                </button>
              )}
              {onImportBackupJson && (
                <>
                  <input ref={backupFileInputRef} type="file" accept=".json,application/json" onChange={handleSelectBackupFile} className="hidden" />
                  <button
                    type="button" onClick={() => backupFileInputRef.current?.click()}
                    className="dr-press min-h-[44px] px-3 py-2 rounded-xl border border-hairline bg-[var(--bg-surface)] text-ink dr-phone-meta text-xs font-semibold hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Upload strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                    <span>استرجاع نسخة</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {pendingRestoreFile && (
            <RestoreConfirmCard
              key={pendingRestoreFile.fileName}
              fileName={pendingRestoreFile.fileName}
              preview={pendingRestoreFile.previewSummary}
              busy={isRestoringBackup}
              onCancel={() => setPendingRestoreFile(null)}
              onConfirm={(mode) => void handleConfirmRestoreBackup(mode)}
            />
          )}

          {backupStatus && (
            <div role="status" className={`rounded-xl border px-3 py-2 dr-phone-meta text-xs font-medium ${backupStatus.tone === 'ok' ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200 sun:text-emerald-800' : 'border-rose-400/35 bg-rose-500/10 text-rose-200 sun:text-rose-800'}`}>
              {backupStatus.text}
            </div>
          )}
        </div>
      )}
      <SyncDiagnosticsButton />
    </>
  );
};
