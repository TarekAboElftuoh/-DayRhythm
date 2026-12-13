import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { MemoryCategory, MemoryItem } from '../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../engines/lifeRhythmEngine';
import { MemoryItemEditor } from './MemoryItemEditor';

export { MemoryItemEditor } from './MemoryItemEditor';
export type { MemoryItemEditorProps } from './MemoryItemEditor';

const MEMORY_CATEGORIES: MemoryCategory[] = [
  'priority',
  'sleep',
  'fasting',
  'hydration',
  'work_devops',
  'travel',
  'general',
];

interface MemoryItemCardProps {
  memory: MemoryItem;
  onSave?: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDelete: (id: string) => void;
  variant?: 'sidebar' | 'modal';
}

export const MemoryItemCard: React.FC<MemoryItemCardProps> = ({
  memory,
  onSave,
  onDelete,
  variant = 'sidebar',
}) => {
  const [draftText, setDraftText] = useState(memory.ruleText);
  const [draftCategory, setDraftCategory] = useState<MemoryCategory>(memory.category);
  const [isFocused, setIsFocused] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setDraftText(memory.ruleText);
    setDraftCategory(memory.category);
  }, [memory.id, memory.ruleText, memory.category]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.max(el.scrollHeight, 26)}px`;
  }, [draftText, isFocused]);

  const trimmedDraft = draftText.trim();
  const hasChanges =
    trimmedDraft !== memory.ruleText.trim() || draftCategory !== memory.category;
  const canSave = Boolean(onSave && hasChanges && trimmedDraft.length > 0);
  const isEditable = Boolean(onSave);

  const handleSave = () => {
    if (!canSave || !onSave) return;
    onSave(memory.id, {
      category: draftCategory,
      ruleText: trimmedDraft.slice(0, 320),
    });
    setIsFocused(false);
    textareaRef.current?.blur();
    setJustSaved(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      setJustSaved(false);
    }, 1800);
  };

  const handleRevert = () => {
    setDraftText(memory.ruleText);
    setDraftCategory(memory.category);
    setIsFocused(false);
    textareaRef.current?.blur();
  };

  const focusEditor = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // ignore selection error
    }
  };

  const sourceLabel =
    memory.source === 'gemini'
      ? 'محفوظ من الشات'
      : memory.source === 'system_seed'
        ? 'قاعدة أساسية'
        : 'يدوي';

  const containerClass =
    variant === 'modal'
      ? `rounded-xl border transition-colors px-3 py-2.5 space-y-2 ${
          hasChanges || isFocused
            ? 'border-[var(--dr-aqua)]/55 bg-[var(--dr-aqua)]/[0.05]'
            : 'border-hairline bg-ink/[0.03] hover:border-ink/20'
        }`
      : `py-2.5 first:pt-0 space-y-1.5 rounded-xl transition-colors ${
          hasChanges || isFocused ? 'px-2 bg-[var(--dr-aqua)]/[0.05] -mx-1' : ''
        }`;

  return (
    <div className={containerClass}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          {isEditable && (isFocused || hasChanges) ? (
            <select
              value={draftCategory}
              onChange={(e) => setDraftCategory(e.target.value as MemoryCategory)}
              aria-label="تصنيف القاعدة"
              className="rounded-xl border border-[var(--dr-aqua)]/35 bg-well px-2 py-0.5 text-xs text-[var(--dr-aqua)] focus:outline-none focus:border-[var(--dr-aqua)]"
            >
              {MEMORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {MEMORY_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-semibold text-[var(--dr-aqua)]">
              {MEMORY_CATEGORY_LABELS[draftCategory] ?? 'قواعد عامة'}
            </span>
          )}

          {variant === 'modal' && (
            <span className="text-xs text-zinc-500">· {sourceLabel}</span>
          )}

          {justSaved && !hasChanges && (
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--dr-success)]">
              <Check strokeWidth={1.75} className="w-4 h-4" />
              <span>تم الحفظ</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {isEditable && !hasChanges && (
            <button
              type="button"
              onClick={focusEditor}
              aria-label="تحرير نص القاعدة"
              title="تحرير نص القاعدة مباشرة"
              className="dr-press dr-press--chip p-1 rounded-xl text-zinc-500 hover:text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/10 cursor-pointer"
            >
              <Pencil strokeWidth={1.75} className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDelete(memory.id)}
            aria-label="حذف القاعدة"
            title="حذف القاعدة"
            className="dr-press dr-press--chip p-1 rounded-xl text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
          >
            <Trash2 strokeWidth={1.75} className="w-4 h-4" />
          </button>
        </div>
      </div>

      <MemoryItemEditor
        textareaRef={textareaRef}
        draftText={draftText}
        trimmedLength={trimmedDraft.length}
        isEditable={isEditable}
        isFocused={isFocused}
        hasChanges={hasChanges}
        canSave={canSave}
        onFocus={() => setIsFocused(true)}
        onBlur={() => {
          if (!hasChanges) {
            setIsFocused(false);
          }
        }}
        onChange={setDraftText}
        onSave={handleSave}
        onRevert={handleRevert}
      />
    </div>
  );
};
