import React, { useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../types/dayrhythm';
import { MEMORY_CATEGORY_LABELS } from '../engines/lifeRhythmEngine';
import { MemoryItemCard } from './MemoryItemCard';
import { EmptyState } from './ui/EmptyState';

/** The one memory list, shared by Settings and the Gemini sidebar. */
export const MemoryList: React.FC<{
  memories: MemoryItem[];
  onSave?: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDelete: (id: string) => void;
  variant: 'sidebar' | 'modal';
}> = ({ memories, onSave, onDelete, variant }) => {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const shown = q
    ? memories.filter(
        (m) => m.ruleText.toLowerCase().includes(q) || MEMORY_CATEGORY_LABELS[m.category].toLowerCase().includes(q)
      )
    : memories;

  return (
    <div className="space-y-2.5">
      {memories.length > 4 && (
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          // Inside the Settings form, Enter must not submit (save) it.
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
          placeholder="ابحث في قواعد الذاكرة"
          className="w-full min-h-[44px] sm:min-h-[34px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)]"
        />
      )}

      {shown.length === 0 ? (
        <EmptyState
          icon={memories.length === 0 ? BookOpen : Search}
          title={memories.length === 0 ? 'لا توجد قواعد ذاكرة محفوظة بعد' : 'لا توجد قواعد مطابقة للبحث'}
        />
      ) : (
        <ul className="divide-y divide-white/10 [html.theme-sun_&]:divide-[var(--sun-hairline)] max-h-[340px] overflow-y-auto ps-1">
          {shown.map((mem) => (
            <li key={mem.id}>
              <MemoryItemCard memory={mem} onSave={onSave} onDelete={onDelete} variant={variant} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
