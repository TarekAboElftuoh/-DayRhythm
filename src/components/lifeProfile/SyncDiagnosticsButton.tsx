import React, { useState } from 'react';
import { ClipboardCopy } from 'lucide-react';
import { isNetworkRecoveryRunning } from '../../firebase/errorAndRecovery';
import { getSyncDiagnostics } from '../../services/cloudState/syncDiagnostics';

/** One-tap copy of the in-memory sync health snapshot, with an inline confirmation toast. */
export const SyncDiagnosticsButton: React.FC = () => {
  const [note, setNote] = useState<string | null>(null);

  const copy = async () => {
    const text = getSyncDiagnostics({ networkResetRunning: isNetworkRecoveryRunning() });
    try {
      await navigator.clipboard.writeText(text);
      setNote('تم نسخ تشخيص المزامنة');
    } catch {
      setNote('تعذر النسخ — اسمح للتطبيق بالوصول للحافظة');
    }
    window.setTimeout(() => setNote(null), 2500);
  };

  return (
    <div dir="rtl" className="pt-3 border-t border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs">
      <button
        type="button" onClick={() => void copy()}
        className="min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] flex items-center gap-2 cursor-pointer transition-colors"
      >
        <ClipboardCopy strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>نسخ تشخيص المزامنة</span>
      </button>
      {note && <span role="status" className="text-emerald-300 [html.theme-sun_&]:text-emerald-700 font-medium">{note}</span>}
    </div>
  );
};
