import { useState, useSyncExternalStore } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { deleteStyleExample, getStyleExamples, subscribeStyleExamples } from '../../ai/memory/styleStore';
import { GlassButton } from '../ui/GlassButton';

export function AssistantMemoryControls() {
  const examples = useSyncExternalStore(subscribeStyleExamples, getStyleExamples, getStyleExamples);
  if (!examples.length) return null;
  return (
    <section className="space-y-1.5 pt-2 border-t border-hairline text-xs">
      <h4 className="font-semibold text-ink">تعديلات محفوظة</h4>
      {examples.map(({ id, in: text }) => <MemoryRow key={id} text={text} deletable={() => deleteStyleExample(id)} />)}
    </section>
  );
}

function MemoryRow({ text, deletable }: { text: string; deletable: () => void }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] ps-3 pe-1 py-1">
      <bdi className="truncate text-ink">{text}</bdi>
      <GlassButton variant="ghost" size="icon" onClick={deletable} aria-label={`حذف «${text}»`} className="shrink-0 text-[var(--text-muted)] hover:text-rose-400">
        <Trash2 strokeWidth={1.75} className="size-4" aria-hidden="true" />
      </GlassButton>
    </div>
  );
}
