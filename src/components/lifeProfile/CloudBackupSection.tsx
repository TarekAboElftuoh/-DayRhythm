import React, { useRef, useState } from 'react';
import { AlertTriangle, Cloud, Download, ExternalLink, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import { getDriveApiStatus } from '../../services/googleDriveStorage';
import { SyncDiagnosticsButton } from './SyncDiagnosticsButton';

export const CloudBackupSection: React.FC<{
  calendarConnected: boolean;
  googleDriveSynced: boolean;
  onSyncGoogleDriveNow?: () => Promise<boolean>;
  isSyncingGoogleDrive: boolean;
  onExportBackupJson?: () => void;
  onImportBackupJson?: (rawText: string) => Promise<{ ok: boolean; summaryAr: string }>;
}> = ({
  calendarConnected,
  googleDriveSynced,
  onSyncGoogleDriveNow,
  isSyncingGoogleDrive,
  onExportBackupJson,
  onImportBackupJson,
}) => {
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
      try {
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || parsed.app !== 'DayRhythm') {
          setBackupStatus({ tone: 'error', text: 'الملف غير صالح — اختر ملف نسخة احتياطية مُصدَّر من «إيقاع اليوم».' });
          setPendingRestoreFile(null);
          return;
        }
        const medsCount = Array.isArray(parsed.medications) ? parsed.medications.length : 0;
        const memCount = Array.isArray(parsed.memories) ? parsed.memories.length : 0;
        const actsCount = Array.isArray(parsed.creativeActivities) ? parsed.creativeActivities.length : 0;
        const exportedAt = typeof parsed.exportedAtIso === 'string' ? parsed.exportedAtIso.slice(0, 10) : 'غير محدد';
        setPendingRestoreFile({
          fileName: file.name,
          rawText,
          previewSummary: `تاريخ النسخة: ${exportedAt} · ${medsCount} علاجات · ${memCount} ذاكرة · ${actsCount} نشاط إبداعي + الثوابت والماء والإعدادات`,
        });
      } catch {
        setBackupStatus({ tone: 'error', text: 'تعذر قراءة ملف JSON — تأكد أنه ملف نسخة احتياطية سليم.' });
        setPendingRestoreFile(null);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingRestoreFile || !onImportBackupJson) return;
    setIsRestoringBackup(true);
    try {
      const res = await onImportBackupJson(pendingRestoreFile.rawText);
      setBackupStatus({ tone: res.ok ? 'ok' : 'error', text: res.summaryAr });
      if (res.ok) setPendingRestoreFile(null);
    } finally {
      setIsRestoringBackup(false);
    }
  };

  return (
    <>
      <div className="pt-3 border-t border-white/10 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold text-white flex items-center gap-1.5">
              <Cloud strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
              <span>مزامنة الحساب السحابية (Google Drive AppData)</span>
              {googleDriveSynced && (
                <span className="text-xs px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">✓ متزامن</span>
              )}
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              تخزين سحابي مجاني ومشفّر ومحمي في حسابك Google لحفظ الدستور، العلاجات، ذاكرة Gemini، وإعدادات الكبسولة دون فقدانها أبداً.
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
                        setDriveSyncNotice('خدمة Google Drive API معطلة. فعّلها في مشروعك على Google Cloud.');
                        setDriveEnableUrl(statusInfo.enableUrl);
                      } else {
                        setDriveSyncNotice('تعذر رفع النسخة السحابية الآن — تأكد من الاتصال وجدد ربط Google إذا تطلب الأمر.');
                      }
                    }
                  } finally { setIsSyncingDriveLocal(false); }
                }}
                className="px-3 py-1.5 rounded-xl border border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] text-xs font-bold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw strokeWidth={1.75} className={`w-4 h-4 ${isSyncingGoogleDrive || isSyncingDriveLocal ? 'animate-spin' : ''}`} />
                <span>{isSyncingGoogleDrive || isSyncingDriveLocal ? 'جارٍ المزامنة...' : 'مزامنة الحساب الآن'}</span>
              </button>
            ) : (
              <span className="text-xs text-zinc-500">{calendarConnected ? 'المزامنة التلقائية قيد العمل' : 'سجّل الدخول بـ Google لتفعيل المزامنة'}</span>
            )}
          </div>
        </div>
        {driveSyncNotice && (
          <div className="text-xs text-zinc-200 bg-black/40 border border-[var(--dr-aqua)]/30 rounded-xl p-3 space-y-2">
            <p className="flex items-start gap-2"><AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />{driveSyncNotice}</p>
            {driveEnableUrl && (
              <div>
                <a href={driveEnableUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs hover:bg-emerald-500/30 transition-colors">
                  <span>تفعيل Google Drive API في مشروعك (اضغط هنا)</span>
                  <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {(onExportBackupJson || onImportBackupJson) && (
        <div className="pt-3 border-t border-white/10 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-white flex items-center gap-1.5">
                <ShieldCheck strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
                <span>النسخ الاحتياطي والاسترجاع الكامل (JSON)</span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">يحفظ علاجاتك، ذاكرة Gemini، الثوابت، الأنشطة، الماء، وتفضيلات الكبسولة واللوجو في ملف آمن بدون أي مفاتيح أو توكنات.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onExportBackupJson && (
                <button
                  type="button"
                  onClick={() => { onExportBackupJson(); setBackupStatus({ tone: 'ok', text: 'تم تنزيل ملف النسخة الاحتياطية بنجاح ✓' }); }}
                  className="px-3 py-1.5 rounded-xl border border-[var(--dr-aqua)]/45 bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] text-xs font-bold hover:bg-[var(--dr-aqua)]/25 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download strokeWidth={1.75} className="w-4 h-4" />
                  <span>تصدير نسخة</span>
                </button>
              )}
              {onImportBackupJson && (
                <>
                  <input ref={backupFileInputRef} type="file" accept=".json,application/json" onChange={handleSelectBackupFile} className="hidden" />
                  <button
                    type="button" onClick={() => backupFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl border border-white/15 bg-white/[0.04] text-zinc-200 text-xs font-semibold hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload strokeWidth={1.75} className="w-4 h-4" />
                    <span>استرجاع نسخة</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {pendingRestoreFile && (
            <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-3 space-y-2">
              <div className="text-xs font-bold text-amber-200">تأكيد استرجاع: {pendingRestoreFile.fileName}</div>
              <div className="text-xs text-zinc-200">{pendingRestoreFile.previewSummary}</div>
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => setPendingRestoreFile(null)} className="px-3 py-1 rounded-xl border border-white/15 text-xs text-zinc-300 hover:text-white cursor-pointer">إلغاء</button>
                <button type="button" disabled={isRestoringBackup} onClick={() => void handleConfirmRestoreBackup()} className="px-3.5 py-1 rounded-xl bg-amber-400 text-black text-xs font-bold hover:bg-amber-300 disabled:opacity-50 cursor-pointer">
                  {isRestoringBackup ? 'جارٍ الاسترجاع...' : 'تأكيد الاسترجاع ومزامنة السحابة ✓'}
                </button>
              </div>
            </div>
          )}

          {backupStatus && (
            <div className={`rounded-xl border px-3 py-2 text-xs font-medium ${backupStatus.tone === 'ok' ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200' : 'border-rose-400/35 bg-rose-500/10 text-rose-200'}`}>
              {backupStatus.text}
            </div>
          )}
        </div>
      )}
      <SyncDiagnosticsButton />
    </>
  );
};
