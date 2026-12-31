import React, { useLayoutEffect } from 'react';
import { ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import type {
  AppLanguage,
  GeoLocation,
  LifeProfile,
  PendingProposal,
  PersistedChatMessage,
  SettingsSnapshotContext,
} from '../../types/dayrhythm';
import { DEFAULT_TZ, formatIsoTo12h } from '../../engines/prayerEngine';
import { cleanDisplayMessageText } from '../../services/geminiClient';
import { ProposalConfirmBlock } from './ProposalConfirmBlock';
import { isMemoryOnlyProposal, MemorySuggestionChips } from './MemoryChips';
import { liveSettingValuesFromProfile } from '../../ai/memory/memoryConflicts';
import { ChatMessageExtras } from './ChatMessageExtras';
import { ChatEmptyState } from './ChatEmptyState';
import { ReplyText } from './ReplyText';
import type { AssistantMode, ChatEmptyStateProps } from './types';
import { TimeText } from '../ui/TimeText';
import { useStreamedRow, useStreamedText } from './streamedReply';

export { ChatEmptyState } from './ChatEmptyState';

/** The only reader of the live text: a chunk repaints this and nothing above it. */
const StreamedText: React.FC<{ onGrow: () => void }> = ({ onGrow }) => {
  const text = useStreamedText();
  useLayoutEffect(onGrow, [text, onGrow]);
  return <ReplyText text={cleanDisplayMessageText(text)} />;
};

export const ChatMessageList: React.FC<ChatEmptyStateProps & {
  visibleMessages: PersistedChatMessage[];
  loading: boolean;
  streamingMsgId: string | null;
  streamStatusText: string;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  threadEndRef: React.RefObject<HTMLDivElement | null>;
  onScroll: () => void;
  /** Must be stable: it runs whenever the live reply grows. */
  onStreamGrow: () => void;
  language: AppLanguage;
  activeLocation: GeoLocation;
  lifeProfile: LifeProfile;
  currentSettingsSnapshot?: SettingsSnapshotContext;
  memoriesCount: number;
  needsAuth: boolean;
  userCoords: { lat: number; lng: number };
  executingProposalId: string | null;
  onRetryMessage: (prompt?: string, targetMode?: AssistantMode) => void;
  onConfirmProposal: (msgId: string, proposal: PendingProposal) => void;
  onCancelProposal: (msgId: string) => void;
}> = ({
  visibleMessages, loading, streamingMsgId, streamStatusText, dayInsights,
  scrollContainerRef, threadEndRef, onScroll, onStreamGrow,
  language, activeLocation, lifeProfile, currentSettingsSnapshot,
  needsAuth, userCoords, executingProposalId, onRetryMessage, onConfirmProposal, onCancelProposal,
}) => {
  const hasOnlyWelcome =
    visibleMessages.length === 0 ||
    (visibleMessages.length === 1 && visibleMessages[0]?.id === 'welcome-1');
  const streamedRow = useStreamedRow();
  // Same key as the saved reply that replaces it, so the bubble never remounts.
  const isLive = streamedRow !== null && streamedRow.id === streamingMsgId && !visibleMessages.some((m) => m.id === streamingMsgId);
  const thread = hasOnlyWelcome ? [] : visibleMessages;
  const displayMessages = isLive ? [...thread, streamedRow] : thread;

  return (
  <div
    ref={scrollContainerRef}
    onScroll={onScroll}
    className="flex-1 min-h-0 flex flex-col overflow-y-auto px-4 sm:px-5 py-4 space-y-4 max-sm:px-3 max-sm:py-3 max-sm:space-y-3"
  >
    {hasOnlyWelcome && !loading && <ChatEmptyState dayInsights={dayInsights} />}

    {displayMessages.map((m) => {
      const isStreamingThis = streamingMsgId === m.id;
      const displayProposal = m.pendingProposal;
      return (
        <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}>
          <article
            className={`${m.role === 'user' ? 'max-w-full text-[14.5px]' : 'max-w-[92%] text-[15px]'} sm:max-w-[85%] rounded-2xl px-4 py-3 leading-relaxed transition-colors ${
              m.role === 'user'
                ? 'border dr-chosen rounded-ss-md font-semibold text-ink'
                : m.error
                  ? 'bg-rose-500/10 border border-rose-500/30 text-rose-200 sun:text-rose-700'
                  : 'border border-hairline bg-[var(--dr-modal-surface)] rounded-ee-md text-ink'
            }`}
          >
            <div className="flex items-center justify-between gap-3 text-xs font-normal text-[var(--dr-ink-soft)] mb-0.5">
              <span>
                {m.role === 'user' ? (
                  'أنت'
                ) : m.provider !== 'cloud' ? 'المساعد' : (
                  <>
                    <bdi dir="ltr">Gemini</bdi>
                    {m.mode === 'maps' ? ' · أماكن' : m.mode !== 'search' ? '' : m.sources?.length ? ' · بحث الويب' : ' · معلومات'}
                  </>
                )}
              </span>
              {m.createdAtIso && (
                <span className="font-mono-tabular">
                  <TimeText value={formatIsoTo12h(m.createdAtIso, language, {
                      includeDate: false,
                      timeZone: activeLocation.timeZone || lifeProfile.currentTimeZone || DEFAULT_TZ,
                    })} />
                </span>
              )}
            </div>

            <div className="whitespace-pre-wrap break-words [text-wrap:pretty]">
              {isLive && isStreamingThis ? <StreamedText onGrow={onStreamGrow} /> : m.role === 'model' ? <ReplyText text={cleanDisplayMessageText(m.text)} /> : cleanDisplayMessageText(m.text)}
              {isStreamingThis && (
                <span className="inline-block w-1.5 h-3.5 align-middle me-1 bg-[var(--dr-aqua)] motion-safe:animate-pulse" aria-hidden="true" />
              )}
            </div>

            {m.error && m.retryPrompt && (
              <div className="mt-2.5 pt-2 border-t border-rose-500/20 flex items-center justify-between gap-2">
                <span className="text-xs text-rose-300/80 sun:text-rose-700">يمكنك إعادة إرسال الرسالة مباشرة</span>
                <GlassButton
                  variant="danger"
                  size="sm"
                  disabled={loading}
                  onClick={() => onRetryMessage(m.retryPrompt, m.mode)}
                  className="whitespace-nowrap"
                >
                  <RefreshCw strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
                  <span>إعادة المحاولة</span>
                </GlassButton>
              </div>
            )}

            {m.role === 'model' && !m.error && !isStreamingThis && m.id !== 'welcome-1' && m.cached && m.retryPrompt && (
              <div className="mt-2 pt-1.5 border-t border-hairline flex items-center justify-end text-xs text-[var(--text-muted)]">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onRetryMessage(m.retryPrompt, m.mode)}
                  className="dr-press inline-flex min-h-[44px] pointer-fine:sm:min-h-0 px-2 sm:px-0 items-center gap-1 rounded-lg text-xs text-[var(--text-muted)] hover:text-[var(--dr-aqua)] cursor-pointer disabled:opacity-40"
                  title="توليد رد جديد وتجاوز الذاكرة المؤقتة"
                >
                  <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تحديث الرد</span>
                </button>
              </div>
            )}

            {m.executionLinks && m.executionLinks.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-hairline flex flex-wrap gap-2">
                {m.executionLinks.map((lnk, i) => (
                  <a key={i} href={lnk.htmlLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] pointer-fine:sm:min-h-0 max-w-full items-center gap-1.5 text-xs text-[var(--dr-success)] hover:underline">
                    <span className="min-w-0 [overflow-wrap:anywhere]">فتح «<bdi>{lnk.title}</bdi>» في <bdi dir="ltr">Google Calendar</bdi></span>
                    <ExternalLink strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}

            {displayProposal && (
              isMemoryOnlyProposal(displayProposal) ? (
                <MemorySuggestionChips
                  msgId={m.id}
                  proposal={displayProposal}
                  isExecuting={executingProposalId === m.id}
                  liveSettings={liveSettingValuesFromProfile(lifeProfile)}
                  onConfirm={onConfirmProposal}
                  onCancel={onCancelProposal}
                />
              ) : (
                <ProposalConfirmBlock
                  msgId={m.id}
                  proposal={displayProposal}
                  lifeProfile={lifeProfile}
                  currentSettingsSnapshot={currentSettingsSnapshot}
                  needsAuth={needsAuth}
                  language={language}
                  executingProposalId={executingProposalId}
                  onConfirm={onConfirmProposal}
                  onCancel={onCancelProposal}
                />
              )
            )}

            <ChatMessageExtras message={m} visibleMessages={displayMessages} userCoords={userCoords} />
          </article>
        </div>
      );
    })}

    {loading && !streamingMsgId && (
      <div className="flex justify-end">
        <div className="rounded-2xl border border-hairline bg-[var(--dr-modal-surface)] px-4 py-3 text-xs text-[var(--text-muted)] flex items-center gap-2.5">
          <LoaderCircle strokeWidth={1.75} className="w-4 h-4 animate-spin text-[var(--dr-aqua)]" aria-hidden="true" />
          <span>{streamStatusText || 'جارٍ إعداد الرد'}</span>
        </div>
      </div>
    )}

    <div ref={threadEndRef} />
  </div>
  );
};
