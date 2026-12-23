import { useState, useSyncExternalStore } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { deleteStyleExample, getStyleExamples, subscribeStyleExamples } from '../../ai/memory/styleStore';
import { acceptLearningOffer, getLearningOffer, subscribeLearningOffers } from './assistantLearning';
import { GlassButton } from '../ui/GlassButton';

export function LearningOfferButton({ id }: { id: string }) {
  const offer = useSyncExternalStore(
    subscribeLearningOffers,
    () => getLearningOffer(id),
    () => getLearningOffer(id),
  );
  const [dismissed, setDismissed] = useState(false);
  if (!offer || dismissed) return null;

  return (
    <div dir="rtl" className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 py-2 text-xs">
      <span className="min-w-0 flex-1 text-ink">أفتكر التعديل ده للمرات الجاية؟</span>
      <div className="flex shrink-0 items-center gap-1.5">
        <GlassButton
          variant="primary"
          size="sm"
          onClick={() => void acceptLearningOffer(id)}
          className="min-h-[44px] sm:min-h-[34px] px-3 text-xs"
        >
          <Check strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
          <span>حفظ</span>
        </GlassButton>
        <GlassButton
          variant="ghost"
          size="sm"
          onClick={() => setDismissed(true)}
          className="min-h-[44px] sm:min-h-[34px] px-2.5 text-xs text-[var(--text-muted)]"
        >
          <X strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
          <span>لأ</span>
        </GlassButton>
      </div>
    </div>
  );
}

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
