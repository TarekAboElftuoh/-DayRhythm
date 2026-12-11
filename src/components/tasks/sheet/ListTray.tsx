import React, { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { haptic } from '../../../services/hapticBridge';
import { sheetChip, taskSheetTokens } from './taskSheetTokens';

export interface ListTrayProps {
  lists: string[];
  value: string;
  onChange: (listId: string) => void;
  onAddList?: (name: string) => void;
}

/** Pure-OLED list selector with inline "+ قائمة جديدة" creator for Add and Edit. */
export const ListTray: React.FC<ListTrayProps> = ({ lists, value, onChange, onAddList }) => {
  const [adding, setAdding] = useState<string | null>(null);

  const submit = () => {
    const clean = (adding ?? '').trim().slice(0, 24);
    if (clean && onAddList) {
      onAddList(clean);
      onChange(clean);
      haptic('click');
    }
    setAdding(null);
  };

  return (
    <div role="group" aria-label="القائمة" className={taskSheetTokens.tray}>
      <div className="flex flex-wrap items-center gap-1.5">
        {lists.map((list) => (
          <button
            key={list}
            type="button"
            aria-pressed={list === value}
            onClick={() => {
              haptic('tick');
              onChange(list);
            }}
            className={sheetChip(list === value)}
          >
            {list}
          </button>
        ))}

        {onAddList && adding === null && (
          <button
            type="button"
            onClick={() => {
              haptic('tick');
              setAdding('');
            }}
            className={taskSheetTokens.ghostPill}
          >
            <Plus strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
            <span>قائمة جديدة</span>
          </button>
        )}
      </div>

      {onAddList && adding !== null && (
        <div className="flex items-center gap-1.5">
          <input
            autoFocus
            type="text"
            maxLength={24}
            data-esc-local=""
            aria-label="اسم القائمة الجديدة"
            placeholder="اسم القائمة الجديدة..."
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setAdding(null);
              }
            }}
            className={`${taskSheetTokens.field} min-w-0 flex-1 text-xs`}
          />
          <button
            type="button"
            aria-label="حفظ القائمة"
            disabled={!adding.trim()}
            onClick={submit}
            className={`${taskSheetTokens.chipOn} disabled:opacity-40`}
          >
            <Check strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="إلغاء"
            onClick={() => setAdding(null)}
            className={taskSheetTokens.chip}
          >
            <X strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
};
