import React, { useState, useSyncExternalStore } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import { getCloudMemoriesSnapshot, removeAiMemory, subscribeCloudMemories } from '../../ai/memoryStore';
import { findNearDuplicate, type NearDuplicateMatch } from '../../ai/memory/memoryConflicts';
import { MemoryList } from '../MemoryList';
import { MemorySuggestionChip } from '../gemini/MemorySuggestionChip';
import { GlassButton } from '../ui/GlassButton';
import { GlassInput } from '../ui/GlassInput';
import { GlassSelect } from '../ui/GlassSelect';
import { GeminiApiKeySection } from './GeminiApiKeySection';
import { SettingsCard } from './SettingsCard';

const MEMORY_CATEGORIES = Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[];
const CATEGORY_OPTIONS = MEMORY_CATEGORIES.map((id) => ({ id, label: MEMORY_CATEGORY_LABELS[id] }));

export interface PermanentMemoryEditorProps {
  memories: MemoryItem[];
  onAddMemory: (input: { category: MemoryCategory; ruleText: string; source?: MemoryItem['source'] }) => void;
  onUpdateMemory?: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDeleteMemory: (id: string) => void;
  variant: 'sidebar' | 'modal';
}

/** Shared permanent memory add-form and list used by Settings. */
export const PermanentMemoryEditor: React.FC<PermanentMemoryEditorProps> = ({
  memories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  variant,
}) => {
  const [category, setCategory] = useState<MemoryCategory>('priority');
  const [text, setText] = useState('');
  const [pendingDuplicate, setPendingDuplicate] = useState<{
    candidate: string;
    match: NearDuplicateMatch;
  } | null>(null);

  const cloudRows = useSyncExternalStore(
    subscribeCloudMemories,
    getCloudMemoriesSnapshot,
    getCloudMemoriesSnapshot,
  );
  const corrections = cloudRows.filter((row) => row.kind === 'correction');

  const add = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const match = onUpdateMemory ? findNearDuplicate(trimmed, memories) : null;
    if (match) {
      setPendingDuplicate({ candidate: trimmed, match });
      return;
    }
    onAddMemory({ category, ruleText: trimmed, source: 'user' });
    setText('');
  };

  const confirmReplace = () => {
    if (!pendingDuplicate || !onUpdateMemory) return;
    onUpdateMemory(pendingDuplicate.match.existingId, {
      category,
      ruleText: pendingDuplicate.candidate,
    });
    setPendingDuplicate(null);
    setText('');
  };

  const isSidebar = variant === 'sidebar';
  const inputId = isSidebar ? 'quick-mem-input' : 'settings-mem-input';

  return (
    <div className="space-y-3">
      <div
        className={
          isSidebar
            ? 'space-y-2 pb-3 border-b border-hairline'
            : 'flex flex-col sm:flex-row gap-2'
        }
      >
        {isSidebar ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={inputId} className="dr-phone-body text-xs font-semibold text-ink">
                الذاكرة الدائمة
              </label>
              <GlassSelect
                label="تصنيف القاعدة"
                value={category}
                options={CATEGORY_OPTIONS}
                onChange={setCategory}
                className="min-w-32 dr-phone-meta text-xs"
              />
            </div>
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <GlassInput
                  id={inputId}
                  maxLength={280}
                  value={text}
                  onValueChange={(v) => { setText(v); if (pendingDuplicate) setPendingDuplicate(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                  placeholder="أضف قاعدة دائمة للمساعد"
                />
              </div>
              <GlassButton
                type="button"
                variant="primary"
                size="sm"
                onClick={add}
                disabled={!text.trim()}
                aria-label="حفظ في الذاكرة الدائمة"
                className="shrink-0 whitespace-nowrap sun:border-[var(--border-active)] sun:bg-[var(--bg-surface)] sun:text-ink sun:disabled:bg-[var(--bg-card-elevated)] sun:disabled:opacity-100"
              >
                <Plus strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                <span>حفظ</span>
              </GlassButton>
            </div>
          </>
        ) : (
          <>
            <GlassSelect
              label="تصنيف القاعدة"
              value={category}
              options={CATEGORY_OPTIONS}
              onChange={setCategory}
              className="w-full sm:w-60"
            />
            <div className="min-w-0 flex-1">
              <GlassInput
                id={inputId}
                maxLength={320}
                value={text}
                onValueChange={(v) => { setText(v); if (pendingDuplicate) setPendingDuplicate(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                placeholder="أضف قاعدة دائمة للمساعد"
              />
            </div>
            <GlassButton
              type="button"
              variant="primary"
              size="md"
              onClick={add}
              disabled={!text.trim()}
              className="shrink-0 whitespace-nowrap dr-phone-meta text-xs"
            >
              <Plus strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
              <span>حفظ</span>
            </GlassButton>
          </>
        )}
      </div>

      {pendingDuplicate && (
        <MemorySuggestionChip
          prompts={[`استبدال القاعدة المشابهة بـ: «${pendingDuplicate.candidate}»؟`]}
          status="pending"
          acceptLabel="استبدال"
          dismissLabel="إلغاء"
          duplicateMatch={pendingDuplicate.match}
          onAccept={confirmReplace}
          onDismiss={() => setPendingDuplicate(null)}
        />
      )}

      <MemoryList memories={memories} onSave={onUpdateMemory} onDelete={onDeleteMemory} variant={variant} />

      {corrections.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-hairline">
          <h4 className="text-xs font-semibold text-ink">اقتراحات مرفوضة</h4>
          <ul className="space-y-1.5">
            {corrections.map((row) => (
              <li
                key={row.id}
                className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] ps-3 pe-1 py-1 text-xs"
              >
                <bdi className="truncate text-ink">{row.text}</bdi>
                <GlassButton
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeAiMemory(row.id)}
                  aria-label={`حذف «${row.text}»`}
                  className="shrink-0 text-[var(--text-muted)] hover:text-rose-400"
                >
                  <Trash2 strokeWidth={1.75} className="size-4" aria-hidden="true" />
                </GlassButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export const GeminiMemorySection: React.FC<{
  isOpen: boolean;
  memories: MemoryItem[];
  onAddMemory: (input: { category: MemoryCategory; ruleText: string }) => void;
  onUpdateMemory?: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDeleteMemory: (id: string) => void;
}> = ({ isOpen, memories, onAddMemory, onUpdateMemory, onDeleteMemory }) => (
  <div className="space-y-4">
    <GeminiApiKeySection isOpen={isOpen} />
    <SettingsCard title={`الذاكرة الدائمة (${memories.length})`} topic="memory">
      <PermanentMemoryEditor
        memories={memories}
        onAddMemory={onAddMemory}
        onUpdateMemory={onUpdateMemory}
        onDeleteMemory={onDeleteMemory}
        variant="modal"
      />
    </SettingsCard>
  </div>
);
