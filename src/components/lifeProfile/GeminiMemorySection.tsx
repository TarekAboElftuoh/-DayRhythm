import React, { useState } from 'react';
import { Brain, Plus } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../../engines/lifeRhythmEngine';
import { MemoryList } from '../MemoryList';
import { GeminiApiKeySection } from './GeminiApiKeySection';
import { SettingsCard } from './SettingsCard';

export const GeminiMemorySection: React.FC<{
  isOpen: boolean;
  memories: MemoryItem[];
  onAddMemory: (input: { category: MemoryCategory; ruleText: string }) => void;
  onUpdateMemory?: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDeleteMemory: (id: string) => void;
}> = ({ isOpen, memories, onAddMemory, onUpdateMemory, onDeleteMemory }) => {
  const [category, setCategory] = useState<MemoryCategory>('priority');
  const [text, setText] = useState('');

  const add = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onAddMemory({ category, ruleText: trimmed });
    setText('');
  };

  return (
    <>
      <GeminiApiKeySection isOpen={isOpen} />
      <SettingsCard title={`ذاكرة Gemini الدائمة (${memories.length} قواعد محفوظة)`} Icon={Brain}>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as MemoryCategory)}
            aria-label="تصنيف القاعدة"
            className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--dr-aqua)] focus:outline-none focus:border-[var(--dr-aqua)]"
          >
            {(Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map((cat) => (
              <option key={cat} value={cat}>{MEMORY_CATEGORY_LABELS[cat]}</option>
            ))}
          </select>
          <input
            type="text" maxLength={320} value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
            placeholder="اكتب أي قاعدة جديدة تريد أن يتذكرها Gemini دائماً..."
            className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-primary)] placeholder:text-zinc-500 focus:outline-none focus:border-[var(--dr-aqua)]"
          />
          <button
            type="button" onClick={add} disabled={!text.trim()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]/45 text-[var(--dr-aqua)] font-semibold hover:bg-[var(--dr-aqua)]/25 disabled:opacity-40 flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
          >
            <Plus strokeWidth={1.75} className="w-4 h-4" />
            <span>حفظ</span>
          </button>
        </div>
        <MemoryList memories={memories} onSave={onUpdateMemory} onDelete={onDeleteMemory} variant="modal" />
      </SettingsCard>
    </>
  );
};
