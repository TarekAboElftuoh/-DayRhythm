import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import { MemoryList } from '../MemoryList';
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

/** Shared permanent memory add-form and list used by both Settings and the Assistant sidebar. */
export const PermanentMemoryEditor: React.FC<PermanentMemoryEditorProps> = ({
  memories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  variant,
}) => {
  const [category, setCategory] = useState<MemoryCategory>('priority');
  const [text, setText] = useState('');

  const add = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onAddMemory({ category, ruleText: trimmed, source: 'user' });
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
                  onValueChange={setText}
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
                onValueChange={setText}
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

      <MemoryList memories={memories} onSave={onUpdateMemory} onDelete={onDeleteMemory} variant={variant} />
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
