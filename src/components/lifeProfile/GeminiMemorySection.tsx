import React, { useState } from 'react';
import { Brain, Plus } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import { MemoryList } from '../MemoryList';
import { GlassButton } from '../ui/GlassButton';
import { GeminiApiKeySection } from './GeminiApiKeySection';
import { SettingsCard } from './SettingsCard';

const MEMORY_CATEGORIES = Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[];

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
            ? 'space-y-2 pb-3 border-b border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)]'
            : 'flex flex-col sm:flex-row gap-2'
        }
      >
        {isSidebar ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={inputId} className="text-xs font-semibold text-[var(--text-primary)]">
                الذاكرة الدائمة
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                aria-label="تصنيف القاعدة"
                className="min-h-[44px] sm:min-h-[36px] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--dr-aqua)]"
              >
                {MEMORY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{MEMORY_CATEGORY_LABELS[cat]}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                id={inputId}
                type="text"
                maxLength={280}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                placeholder="أضف قاعدة دائمة للمساعد"
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-[38px] rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)]"
              />
              <GlassButton
                type="button"
                variant="primary"
                size="sm"
                onClick={add}
                disabled={!text.trim()}
                aria-label="حفظ في الذاكرة الدائمة"
                className="shrink-0 whitespace-nowrap [html.theme-sun_&]:border-[var(--border-active)] [html.theme-sun_&]:bg-[var(--bg-surface)] [html.theme-sun_&]:text-[color:var(--text-primary)] [html.theme-sun_&]:disabled:bg-[var(--bg-card-elevated)] [html.theme-sun_&]:disabled:opacity-100"
              >
                <Plus strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                <span>حفظ</span>
              </GlassButton>
            </div>
          </>
        ) : (
          <>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryCategory)}
              aria-label="تصنيف القاعدة"
              className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--dr-aqua)]"
            >
              {MEMORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{MEMORY_CATEGORY_LABELS[cat]}</option>
              ))}
            </select>
            <input
              id={inputId}
              type="text"
              maxLength={320}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
              placeholder="أضف قاعدة دائمة للمساعد"
              className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)]"
            />
            <GlassButton
              type="button"
              variant="primary"
              size="md"
              onClick={add}
              disabled={!text.trim()}
              className="shrink-0 whitespace-nowrap text-xs"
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
    <SettingsCard title={`الذاكرة الدائمة (${memories.length})`} Icon={Brain}>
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
