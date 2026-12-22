import React, { useEffect, useRef, useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';

const DELETE_CONFIRM_MS = 3000;
export const listPill = (selected: boolean) =>
  `dr-press flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-xl border px-3 dr-phone-meta text-xs cursor-pointer transition-colors ${
    selected
      ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 font-semibold text-[var(--dr-aqua)]'
      : 'border-[var(--border-locked)] bg-[var(--bg-surface)] font-medium text-[var(--text-muted)] hover:text-ink'
  }`;

interface ListStripEditorProps {
  name: string;
  count: number;
  lists: readonly string[];
  onClose: () => void;
  onRename: (to: string) => void;
  onRemove: () => void;
}

export function ListStripEditor({ name, count, lists, onClose, onRename, onRemove }: ListStripEditorProps) {
  const [value, setValue] = useState(name);
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (deleteTimerRef.current !== null) window.clearTimeout(deleteTimerRef.current);
  }, []);

  const disarmDelete = () => {
    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    setConfirmDelete(false);
  };

  const commitEdit = () => {
    const to = value.trim().slice(0, 24);
    if (to && to !== name && lists.includes(to)) {
      setEditError('الاسم موجود');
      return;
    }
    if (to) onRename(to);
    onClose();
  };

  const handleDelete = () => {
    if (!confirmDelete) {
      haptic('tick');
      setEditError(null);
      setConfirmDelete(true);
      deleteTimerRef.current = window.setTimeout(() => {
        deleteTimerRef.current = null;
        setConfirmDelete(false);
      }, DELETE_CONFIRM_MS);
      return;
    }
    haptic('click');
    onRemove();
    onClose();
  };

  return (
    <div className="space-y-1" dir="rtl">
      <div className="flex items-center gap-1">
        <input
          autoFocus
          maxLength={24}
          value={value}
          onChange={(e) => {
            if (editError) setEditError(null);
            if (confirmDelete) disarmDelete();
            setValue(e.target.value);
          }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitEdit(); } else if (e.key === 'Escape') onClose(); }}
          className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--border-locked)] bg-[var(--bg-surface)] focus:border-[var(--dr-aqua)] px-4 dr-phone-meta text-xs text-ink focus:outline-none"
        />
        <button type="button" onClick={commitEdit} aria-label="حفظ" className={listPill(false)}>
          <Check strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleDelete}
          aria-label={confirmDelete ? 'تأكيد حذف القائمة' : 'حذف القائمة'}
          className={
            confirmDelete
              ? 'dr-press flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-full bg-rose-500 px-3 dr-phone-meta text-xs font-semibold text-ink sun:text-on-accent cursor-pointer transition-colors'
              : 'flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-rose-400/30 text-rose-300 cursor-pointer transition-colors'
          }
        >
          <Trash2 strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
          {confirmDelete && <span>تأكيد</span>}
        </button>
      </div>
      <div aria-live="polite" className="empty:hidden px-3 dr-phone-meta text-xs">
        {editError && <p className="text-rose-400">{editError}</p>}
        {confirmDelete && (
          <p className="text-rose-300 sun:text-rose-700">
            ستُنقل مهام القائمة (<bdi dir="ltr">{count}</bdi>) إلى «عام»
          </p>
        )}
      </div>
    </div>
  );
}
