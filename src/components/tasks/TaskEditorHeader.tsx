import React from 'react';
import { X } from 'lucide-react';
import { ArmedDeleteButton } from './ArmedDeleteButton';

/** Typed text that is committed on blur or close. */
export interface TextDraft {
  value: string;
  onChange: (next: string) => void;
  onBlur: () => void;
}

export const editorField = 'w-full rounded-xl border border-white/15 bg-black px-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--dr-aqua)] focus:outline-none';

export const EditorSection: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="space-y-1">
    <p className="text-xs font-medium text-zinc-400">{label}</p>
    {children}
  </div>
);

export const TaskEditorHeader: React.FC<{
  title: TextDraft;
  onClose: () => void;
  onDelete?: () => void;
}> = ({ title, onClose, onDelete }) => (
  <div className="flex items-center gap-1.5">
    <input
      type="text" aria-label="عنوان المهمة" value={title.value} onChange={(e) => title.onChange(e.target.value)} onBlur={title.onBlur}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      className={`${editorField} min-h-[44px] min-w-0 flex-1 font-bold`}
    />
    {onDelete && <ArmedDeleteButton label="حذف المهمة" onConfirm={onDelete} />}
    <button type="button" aria-label="إغلاق" onClick={onClose} className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-zinc-400">
      <X strokeWidth={1.75} className="h-4 w-4" />
    </button>
  </div>
);
