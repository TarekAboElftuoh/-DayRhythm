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
      setNote('تم نسخ تشخيص المزامنة ✓');
    } catch {
      setNote('تعذر النسخ — اسمح للتطبيق بالوصول للحافظة');
    }
    window.setTimeout(() => setNote(null), 2500);
  };

  return (
    <div dir="rtl" className="pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
      <button
        type="button" onClick={() => void copy()}
        className="px-3 py-1.5 rounded-xl border border-white/15 bg-white/[0.04] text-zinc-200 text-xs font-semibold hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)] flex items-center gap-1.5 cursor-pointer"
      >
        <ClipboardCopy strokeWidth={1.75} className="w-4 h-4" />
        <span>نسخ تشخيص المزامنة</span>
      </button>
      {note && <span role="status" className="text-emerald-200">{note}</span>}
    </div>
  );
};
