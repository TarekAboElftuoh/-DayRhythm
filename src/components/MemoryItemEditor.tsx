import React from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { GlassButton } from './ui/GlassButton';

export interface MemoryItemEditorProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  draftText: string;
  trimmedLength: number;
  isEditable: boolean;
  isFocused: boolean;
  hasChanges: boolean;
  canSave: boolean;
  onFocus: () => void;
  onBlur: () => void;
  onChange: (value: string) => void;
  onSave: () => void;
  onRevert: () => void;
}

export const MemoryItemEditor: React.FC<MemoryItemEditorProps> = ({
  textareaRef,
  draftText,
  trimmedLength,
  isEditable,
  isFocused,
  hasChanges,
  canSave,
  onFocus,
  onBlur,
  onChange,
  onSave,
  onRevert,
}) => (
  <>
    <textarea
      ref={textareaRef}
      rows={1}
      maxLength={320}
      readOnly={!isEditable}
      value={draftText}
      onFocus={onFocus}
      onBlur={onBlur}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          onSave();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          onRevert();
        }
      }}
      aria-label="نص قاعدة الذاكرة"
      placeholder="اكتب نص القاعدة..."
      className={`w-full resize-none overflow-hidden rounded-xl text-xs leading-relaxed transition-colors focus:outline-none ${
        isEditable
          ? hasChanges || isFocused
            ? 'border border-[var(--dr-aqua)]/45 bg-veil/80 sun:bg-well px-2.5 py-1.5 text-ink'
            : 'border border-transparent bg-transparent px-1 py-0.5 -mx-1 text-zinc-200 hover:border-ink/15 hover:bg-ink/[0.03] cursor-text'
          : 'border border-transparent bg-transparent text-zinc-200'
      }`}
    />

    {isEditable && (hasChanges || isFocused) && (
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-xs text-zinc-500 font-mono-tabular">
          {trimmedLength}/320
          {hasChanges ? ' · تعديل غير محفوظ' : ' · اضغط لتحرير النص'}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {hasChanges && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onRevert}
              className="dr-press dr-press--chip min-h-[44px] min-w-[44px] px-3 rounded-xl border border-ink/15 text-xs text-zinc-400 hover:text-ink flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw strokeWidth={1.75} className="w-4 h-4" />
              <span>تراجع</span>
            </button>
          )}
          <GlassButton
            variant="primary"
            size="sm"
            onMouseDown={(e) => e.preventDefault()}
            disabled={!canSave}
            onClick={onSave}
            className="px-2.5 py-1 gap-1"
          >
            <Save strokeWidth={1.75} className="w-4 h-4" />
            <span>حفظ</span>
          </GlassButton>
        </div>
      </div>
    )}
  </>
);
