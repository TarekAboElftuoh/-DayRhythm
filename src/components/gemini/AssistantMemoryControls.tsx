import { useSyncExternalStore } from 'react';
import { Trash2 } from 'lucide-react';
import { deleteAlias, getAliases, subscribeAliasRows } from '../../ai/memory/aliasStore';
import { deleteStyleExample, getStyleExamples, subscribeStyleExamples } from '../../ai/memory/styleStore';
import { acceptLearningOffer, getLearningOffer, subscribeLearningOffers } from './assistantLearning';
import { GlassButton } from '../ui/GlassButton';

export function LearningOfferButton({ id }: { id: string }) {
  const offer = useSyncExternalStore(subscribeLearningOffers, () => getLearningOffer(id));
  if (!offer) return null;
  return <GlassButton variant="ghost" size="sm" onClick={() => void acceptLearningOffer(id)}>
    {offer.kind === 'alias' ? 'احفظ كاختصار' : 'تذكّر التعديل ده'}
  </GlassButton>;
}

export function AssistantMemoryControls() {
  const aliases = useSyncExternalStore(subscribeAliasRows, getAliases);
  const examples = useSyncExternalStore(subscribeStyleExamples, getStyleExamples);
  if (!aliases.length && !examples.length) return null;
  return (
    <section className="space-y-1 text-xs">
      <h3 className="font-semibold text-ink">اختصارات وتعديلات محفوظة</h3>
      {aliases.map(({ id, phrase }) => <MemoryRow key={id} text={phrase} deletable={() => deleteAlias(id)} />)}
      {examples.map(({ id, in: text }) => <MemoryRow key={id} text={text} deletable={() => deleteStyleExample(id)} />)}
    </section>
  );
}

function MemoryRow({ text, deletable }: { text: string; deletable: () => void }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      <bdi className="truncate">{text}</bdi>
      <GlassButton variant="ghost" size="sm" className="min-h-[44px] min-w-[44px]" onClick={deletable} aria-label={`حذف «${text}»`}>
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </GlassButton>
    </div>
  );
}
