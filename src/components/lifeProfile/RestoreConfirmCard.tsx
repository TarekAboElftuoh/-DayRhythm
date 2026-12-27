import { useState } from 'react';
import type { RestoreMode } from '../../hooks/backupRestoreMerge';

const SECTIONS = [
  ['medications', 'أدوية'], ['habits', 'عادات'], ['memories', 'ذاكرة'],
  ['creativeActivities', 'أنشطة'], ['dayTasks', 'مهام'],
] as const;

export function describeBackup(payload: Record<string, unknown>): string {
  const date = typeof payload.exportedAtIso === 'string' ? payload.exportedAtIso.slice(0, 10) : 'غير محدد';
  const counts = SECTIONS.flatMap(([key, label]) => {
    const rows = payload[key];
    return Array.isArray(rows) ? [`${label}: ${rows.length}`] : [];
  });
  return [`التاريخ: ${date}`, ...counts].join(' · ');
}

const MODES: Record<RestoreMode, { label: string; confirm: string; note: string }> = {
  merge: {
    label: 'دمج',
    confirm: 'تأكيد الدمج',
    note: 'يضيف ما ينقص من الملف ويدمج سجل الجرعات والعادات والماء. مواعيد أدويتك الحالية وإعداداتك تبقى كما هي.',
  },
  replace: {
    label: 'استبدال',
    confirm: 'تأكيد الاستبدال',
    note: 'يستبدل الأدوية ومواعيدها والعادات والذاكرة والأنشطة والإعدادات وعلامات الإنجاز والسلاسل ووضع السفر بما في الملف، ويحذف ما ليس فيه. سجل الجرعات والماء والمهام تُدمج.',
  },
};

export function RestoreConfirmCard({ fileName, preview, busy, onCancel, onConfirm }: {
  fileName: string;
  preview: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (mode: RestoreMode) => void;
}) {
  const [mode, setMode] = useState<RestoreMode>('merge');
  return (
    <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-3 space-y-2">
      <div className="dr-phone-body text-xs font-semibold text-amber-200 sun:text-amber-800">
        تأكيد استرجاع: <bdi dir="ltr">{fileName}</bdi>
      </div>
      <div className="dr-phone-meta text-xs text-ink leading-relaxed">{preview}</div>
      <div role="radiogroup" aria-label="طريقة الاسترجاع" className="flex gap-2">
        {(Object.keys(MODES) as RestoreMode[]).map((key) => (
          <button
            key={key} type="button" role="radio" aria-checked={mode === key} onClick={() => setMode(key)}
            className={`dr-press min-h-[44px] flex-1 px-3 py-2 rounded-xl border dr-phone-meta text-xs font-semibold cursor-pointer transition-colors ${mode === key ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]' : 'border-hairline text-[var(--text-muted)]'}`}
          >
            {MODES[key].label}
          </button>
        ))}
      </div>
      <p className="dr-phone-meta text-xs text-[var(--text-muted)] leading-relaxed">
        {MODES[mode].note} تُحفظ نسخة من بياناتك الحالية على هذا الجهاز قبل البدء.
      </p>
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={onCancel} className="dr-press min-h-[44px] px-3 py-2 rounded-xl border border-hairline dr-phone-meta text-xs text-[var(--text-muted)] hover:text-ink cursor-pointer transition-colors">إلغاء</button>
        <button type="button" disabled={busy} onClick={() => onConfirm(mode)} className="dr-press min-h-[44px] px-4 py-2 rounded-xl bg-amber-400 text-on-accent dr-phone-meta text-xs font-semibold hover:bg-amber-300 disabled:opacity-50 cursor-pointer transition-colors">
          {busy ? 'جارٍ الاسترجاع...' : MODES[mode].confirm}
        </button>
      </div>
    </div>
  );
}
