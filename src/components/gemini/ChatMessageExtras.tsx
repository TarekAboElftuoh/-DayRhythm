import React, { useState, useSyncExternalStore } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { BookOpen, ChevronDown, ExternalLink, HelpCircle, MapPin } from 'lucide-react';
import { getUsedMemoriesForQuery, type AiMemoryKind } from '../../ai/memoryStore';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import {
  acceptLearningOffer, dismissLearningOffer, getLearningOffer, subscribeLearningOffers,
} from './assistantLearning';
import { MemorySuggestionChip } from './MemorySuggestionChip';

const MEMORY_KIND_AR: Record<AiMemoryKind, string> = {
  rule: 'قاعدة', correction: 'تصحيح', preference: 'تفضيل', fact: 'معلومة',
};

export function appliedRulesForProposal(proposal: PersistedChatMessage['pendingProposal']): string[] {
  if (!proposal) return [];
  const rules: string[] = [];
  if (proposal.actions?.length || proposal.taskActions?.length || proposal.habitActions?.length || proposal.creativeActions?.length) {
    rules.push('احترام أوقات الصلاة والنوم والسحور والقيلولة ونوافذ الفراغ المتاحة.');
  }
  if (proposal.medicationActions?.length) rules.push('مراعاة مواعيد الجرعات وسياسة الصيام والفاصل الزمني الآمن.');
  if (proposal.settingsPatchProposal || proposal.appSettings || proposal.profileUpdates) {
    rules.push('تطبيق التعديل على الإعدادات المسموحة مع حماية إعدادات الصلاة.');
  }
  if (proposal.memoryActions?.length) rules.push('تحديث الذاكرة بموافقتك فقط وبما لا يتعارض مع الإعدادات الحية.');
  if (proposal.hydrationActions?.length || proposal.focusActions?.length || proposal.alarmActions?.length || proposal.shieldActions?.length || proposal.ritualActions?.length) {
    rules.push('تنفيذ إجراءات المتابعة اليومية بعد تأكيدك المباشر.');
  }
  return rules.length > 0 ? rules : ['مراجعة التعديل المقترح محلياً قبل تنفيذه بموافقتك.'];
}

const LocalLearningOfferChip: React.FC<{ id: string }> = ({ id }) => {
  const offer = useSyncExternalStore(
    subscribeLearningOffers,
    () => getLearningOffer(id),
    () => getLearningOffer(id),
  );
  const [busy, setBusy] = useState(false);
  if (!offer) return null;

  return (
    <MemorySuggestionChip
      prompts={[offer.suggestionText]}
      status="pending"
      isBusy={busy}
      acceptLabel="حفظ"
      dismissLabel="لأ"
      onAccept={() => {
        setBusy(true);
        void acceptLearningOffer(id).finally(() => setBusy(false));
      }}
      onDismiss={() => dismissLearningOffer(id)}
    />
  );
};

const SuggestionRationaleLine: React.FC<{
  query?: string;
  proposal?: PersistedChatMessage['pendingProposal'];
}> = ({ query, proposal }) => {
  const [expanded, setExpanded] = useState(false);
  const reduce = useReducedMotion();
  const used = getUsedMemoriesForQuery(query);
  const rules = appliedRulesForProposal(proposal);
  if (used.length === 0 && rules.length === 0) return null;

  const isSuggestion = rules.length > 0;

  return (
    <div dir="rtl" className="mt-2 pt-1.5 border-t border-hairline">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="dr-press dr-press--chip inline-flex min-h-[44px] sm:min-h-[30px] items-center gap-1.5 rounded-lg px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--dr-aqua)] cursor-pointer transition-colors"
      >
        {isSuggestion ? (
          <HelpCircle strokeWidth={1.75} className="size-3.5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
        ) : (
          <BookOpen strokeWidth={1.75} className="size-3.5 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
        )}
        <span>
          {isSuggestion ? (
            <>
              ليه؟
              {used.length > 0 && (
                <> · ذكريات (<bdi dir="ltr">{used.length}</bdi>)</>
              )}
            </>
          ) : (
            <>
              ذكريات مستخدمة (<bdi dir="ltr">{used.length}</bdi>)
            </>
          )}
        </span>
        <ChevronDown
          strokeWidth={1.75}
          aria-hidden="true"
          className={`size-3.5 shrink-0 transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
        />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <m.div
            key="suggestion-rationale-body"
            initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="mt-1.5 space-y-1.5 overflow-hidden ps-2"
          >
            {rules.length > 0 && (
              <ul className="space-y-1">
                {rules.map((rule, idx) => (
                  <li
                    key={idx}
                    className="rounded-lg border border-hairline bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--text-muted)] break-words"
                  >
                    <span className="font-semibold text-ink">القاعدة: </span>
                    {rule}
                  </li>
                ))}
              </ul>
            )}
            {used.length > 0 && (
              <ul className="space-y-1">
                {used.map((mem) => (
                  <li
                    key={mem.id}
                    className="rounded-lg border border-hairline bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] leading-snug text-ink break-words"
                  >
                    <span className="me-1.5 inline-block rounded bg-[var(--dr-aqua)]/15 px-1.5 py-0.5 text-[11px] font-medium text-[var(--dr-aqua)]">
                      {MEMORY_KIND_AR[mem.kind]}
                    </span>
                    <bdi>{mem.text}</bdi>
                  </li>
                ))}
              </ul>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const ChatMessageExtras: React.FC<{
  message: PersistedChatMessage;
  visibleMessages: PersistedChatMessage[];
  userCoords: { lat: number; lng: number };
}> = ({ message: msg, visibleMessages, userCoords }) => {
  const msgIdx = visibleMessages.findIndex((item) => item.id === msg.id);
  const prevUserMsg =
    msgIdx > 0
      ? [...visibleMessages.slice(0, msgIdx)].reverse().find((item) => item.role === 'user')
      : undefined;

  return (
    <>
      {msg.role === 'model' && !msg.error && msg.id !== 'welcome-1' && (
        <SuggestionRationaleLine query={msg.retryPrompt || prevUserMsg?.text} proposal={msg.pendingProposal} />
      )}
      {msg.pendingProposal?.status === 'confirmed' && <LocalLearningOfferChip id={msg.id} />}
      {msg.places && msg.places.length > 0 && (
        <div className="mt-3 pt-3 border-t border-hairline space-y-2.5">
          <div className="text-xs font-semibold text-[var(--dr-aqua)]">الأماكن على خرائط جوجل:</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {msg.places.map((p, idx) => (
              <a
                key={idx}
                href={p.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] rounded-xl border border-hairline bg-well px-3.5 py-3 hover:border-[var(--dr-aqua)] transition-colors block"
              >
                <div className="flex items-center justify-between gap-2 text-ink font-semibold text-xs">
                  <span className="truncate">{p.title}</span>
                  <ExternalLink strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
                </div>
                {p.snippets && p.snippets[0] && (
                  <p className="text-xs text-[var(--text-muted)] mt-1 line-clamp-2">{p.snippets[0]}</p>
                )}
              </a>
            ))}
          </div>
        </div>
      )}

      {msg.role === 'model' && msg.mode === 'maps' && (msg.provider === 'cloud' || msg.places?.length) && (() => {
        const rawQuery = (msg.retryPrompt || prevUserMsg?.text || msg.text || '').trim();
        const isMosque = /(مسجد|مساجد|جامع|جوامع|زاوية|صلاة|الجماعة|mosque)/i.test(rawQuery);
        const fallbackKeyword = isMosque
          ? 'مسجد'
          : rawQuery.replace(/(أقرب|اقرب|في|بالقرب|من|موقعي|الحالي|المفتوحة|الآن|الان|طريقي)/g, ' ').replace(/\s+/g, ' ').trim() || 'أماكن قريبة';
        const gmapsUrl = `https://www.google.com/maps/search/${encodeURIComponent(fallbackKeyword)}/@${userCoords.lat.toFixed(6)},${userCoords.lng.toFixed(6)},18z`;
        return (
          <div className="mt-2.5 pt-2.5 border-t border-hairline flex justify-start" dir="rtl">
            <a
              href={gmapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] sm:min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 px-3.5 py-1.5 text-xs font-semibold text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/20 transition-colors"
            >
              <MapPin strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              <span>{isMosque ? 'افتح أقرب مسجد على خرائط جوجل' : 'افتح على خرائط جوجل (شارعك)'}</span>
              <ExternalLink strokeWidth={1.75} className="w-4 h-4 shrink-0" />
            </a>
          </div>
        );
      })()}

      {msg.sources && msg.sources.length > 0 && (
        <div className="mt-3 pt-2.5 border-t border-hairline space-y-1.5">
          <div className="text-xs font-semibold text-[var(--dr-aqua)]">مصادر البحث الموثقة:</div>
          <div className="flex flex-wrap gap-x-3">
            {msg.sources.map((s, idx) => (
              <a
                key={idx}
                href={s.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] min-w-0 max-w-full items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--dr-aqua)] underline underline-offset-4 transition-colors"
              >
                <bdi className="min-w-0 truncate">{s.title}</bdi>
                <ExternalLink strokeWidth={1.75} className="w-4 h-4 shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
