/** Asked in place of the footer when closing would lose edits. */
export function HabitDiscardPrompt({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <div role="alertdialog" aria-label="تجاهل التغييرات غير المحفوظة؟" className="flex flex-wrap items-center gap-2 border-t border-hairline pt-2 pb-4 sm:pb-0">
      <p className="w-full dr-phone-meta text-xs font-medium text-ink">تجاهل التغييرات غير المحفوظة؟</p>
      <button type="button" autoFocus onClick={onKeep} className="dr-press flex-1 min-h-11 rounded-xl border border-[var(--dr-aqua)]/40 bg-[var(--dr-aqua)]/15 px-3 dr-phone-meta text-xs font-semibold text-ink cursor-pointer">متابعة التعديل</button>
      <button type="button" onClick={onDiscard} className="dr-press min-h-11 rounded-xl border border-hairline bg-[var(--bg-surface)] px-4 dr-phone-meta text-xs font-medium text-ink cursor-pointer">تجاهل التغييرات</button>
    </div>
  );
}
