import React from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { LearningOfferButton } from './AssistantMemoryControls';
import type { PersistedChatMessage } from '../../types/dayrhythm';

export const ChatMessageExtras: React.FC<{
  message: PersistedChatMessage;
  visibleMessages: PersistedChatMessage[];
  userCoords: { lat: number; lng: number };
}> = ({ message: m, visibleMessages, userCoords }) => (
  <>
    {m.provider && <span className="block text-xs text-[var(--text-muted)]">
      {m.provider === 'cloud' ? 'رد سحابي' : m.provider === 'local' ? 'رد محلي' : 'أمر سريع'}
    </span>}
    {m.pendingProposal?.status === 'confirmed' && <LearningOfferButton id={m.id} />}
    {m.places && m.places.length > 0 && (
      <div className="mt-3 pt-3 border-t border-hairline space-y-2.5">
        <div className="text-xs font-semibold text-[var(--dr-aqua)]">الأماكن على خرائط جوجل:</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {m.places.map((p, idx) => (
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

    {m.role === 'model' && m.mode === 'maps' && (m.provider === 'cloud' || m.places?.length) && (() => {
      const msgIdx = visibleMessages.findIndex((item) => item.id === m.id);
      const prevUserMsg = msgIdx > 0 ? [...visibleMessages.slice(0, msgIdx)].reverse().find((item) => item.role === 'user') : undefined;
      const rawQuery = (m.retryPrompt || prevUserMsg?.text || m.text || '').trim();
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

    {m.sources && m.sources.length > 0 && (
      <div className="mt-3 pt-2.5 border-t border-hairline space-y-1.5">
        <div className="text-xs font-semibold text-[var(--dr-aqua)]">مصادر البحث الموثقة:</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {m.sources.map((s, idx) => (
            <a
              key={idx}
              href={s.uri}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--dr-aqua)] underline underline-offset-4 transition-colors"
            >
              <span>{s.title}</span>
              <ExternalLink strokeWidth={1.75} className="w-4 h-4" />
            </a>
          ))}
        </div>
      </div>
    )}
  </>
);
