import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MapPin } from 'lucide-react';
import { getGeminiApiKey } from '../services/geminiClient';
import type { GeminiAssistantViewProps } from './gemini/types';
import { AssistantHeader } from './gemini/AssistantHeader';
import { AssistantContextSheet } from './gemini/AssistantContextSheet';
import { GeminiKeyModal } from './gemini/GeminiKeyModal';
import { ChatMessageList } from './gemini/ChatMessageList';
import { ChatComposer } from './gemini/ChatComposer';
import { useGeminiAssistantController } from './gemini/useGeminiAssistantController';
import { useMobileKeyboardOpen } from '../hooks/useMobileKeyboardOpen';
import { GlassButton } from './ui/GlassButton';
import './GeminiAssistantView.css';

export const GeminiAssistantView: React.FC<GeminiAssistantViewProps> = (props) => {
  const {
    language, activeLocation, needsAuth, isLoggingIn, calendarEvents,
    memories, lifeProfile, currentSettingsSnapshot, loadingEvents,
    onResetChat, onOpenLifeProfile, onDeleteMemory, onRefreshWorkspace,
  } = props;

  // Presentation-only state stays here; everything else comes from the controller hook.
  const [contextOpen, setContextOpen] = useState(false);
  const isKeyboardOpen = useMobileKeyboardOpen();

  const {
    laneOverride, setLaneOverride, loading, conn,
    executingProposalId, handleConfirmProposal, handleCancelProposal, textareaRef, scrollContainerRef,
    threadEndRef, userScrolledUpRef, userCoords, gpsStatus, pendingTasks, visibleMessages,
    streamingMsgId, streamStatus, followStream, stopGeneration, handleSignInClick, requestBrowserGps,
    sendMessage, submit,
  } = useGeminiAssistantController(props);

  const resetThread = () => {
    setContextOpen(false);
    stopGeneration();
    // `chat` goes last: it puts the welcome message back.
    for (const lane of ['maps', 'search', 'chat'] as const) onResetChat(lane);
  };
  const gpsCoordsMatch = gpsStatus.match(/^(.*)\((-?\d+\.\d+,\s*-?\d+\.\d+)\)$/);

  return (
    <div
      data-gemini-active={props.isActive || undefined}
      data-keyboard-open={isKeyboardOpen}
      className="mx-auto flex flex-col flex-1 min-h-0 w-full max-w-[860px] gap-2 lg:gap-3 px-[28px] sm:px-6 py-2 lg:py-4"
    >
      <AssistantHeader
        geminiStatus={conn.geminiStatus}
        onProbe={() => void conn.runGeminiProbe(true)}
        onOpenKey={() => { conn.setApiKeyDraft(getGeminiApiKey()); conn.setKeySaveMessage(null); conn.setShowApiKeyModal(true); }}
        panelOpen={contextOpen}
        onTogglePanel={() => setContextOpen((v) => !v)}
        onReset={resetThread}
      />

      <GeminiKeyModal
        open={conn.showApiKeyModal}
        apiKeyDraft={conn.apiKeyDraft}
        setApiKeyDraft={conn.setApiKeyDraft}
        keySaveMessage={conn.keySaveMessage}
        isProbingKey={conn.isProbingKey}
        onClose={() => conn.setShowApiKeyModal(false)}
        onResetApiKey={() => void conn.handleResetApiKey()}
        onProbe={() => void conn.runGeminiProbe(true)}
        onSaveApiKey={() => void conn.handleSaveApiKey()}
      />

      <AssistantContextSheet
        open={contextOpen}
        onClose={() => setContextOpen(false)}
        memories={memories}
        calendarEvents={calendarEvents}
        pendingTasks={pendingTasks}
        language={language}
        activeLocation={activeLocation}
        lifeProfile={lifeProfile}
        needsAuth={needsAuth}
        isLoggingIn={isLoggingIn}
        loadingEvents={loadingEvents}
        onDeleteMemory={onDeleteMemory}
        onOpenLifeProfile={onOpenLifeProfile}
        onSignInClick={() => void handleSignInClick()}
        onRefreshWorkspace={onRefreshWorkspace}
      />

      <section className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden glass-card rounded-2xl border">
        <AnimatePresence initial={false}>
          {laneOverride === 'maps' && (
            <m.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.18 }} className="shrink-0 overflow-hidden">
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-hairline bg-[var(--bg-card)] px-4 py-2 text-xs">
                <div className="flex items-center gap-2 text-[var(--text-muted)] min-w-0">
                  <MapPin strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
                  <span className="truncate font-mono-tabular">
                    نقطة البحث:{' '}
                    {gpsCoordsMatch ? (
                      <>
                        {gpsCoordsMatch[1]}(<bdi dir="ltr">{gpsCoordsMatch[2]}</bdi>)
                      </>
                    ) : (
                      <bdi>{gpsStatus}</bdi>
                    )}
                  </span>
                </div>
                <GlassButton variant="default" size="sm" onClick={requestBrowserGps} className="whitespace-nowrap shrink-0">
                  تحديث <bdi dir="ltr">GPS</bdi>
                </GlassButton>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        <ChatMessageList
          visibleMessages={visibleMessages} loading={loading} streamingMsgId={streamingMsgId}
          dayInsights={props.dayState && {
            day: props.dayState, profile: lifeProfile, calendarEvents, tasks: props.dayTasks,
            medications: props.medications, habits: props.resolvedHabits ?? [], travel: currentSettingsSnapshot?.travelState,
          }}
          streamStatusText={streamStatus} scrollContainerRef={scrollContainerRef} threadEndRef={threadEndRef}
          onScroll={() => { const el = scrollContainerRef.current; if (el) userScrolledUpRef.current = el.scrollHeight - el.scrollTop - el.clientHeight > 120; }}
          onStreamGrow={followStream}
          language={language} activeLocation={activeLocation} lifeProfile={lifeProfile} currentSettingsSnapshot={currentSettingsSnapshot}
          memoriesCount={memories.length} needsAuth={needsAuth} userCoords={userCoords} executingProposalId={executingProposalId}
          onRetryMessage={(p, m) => { if (p) void sendMessage(p, m, { bypassCache: true }); }}
          onConfirmProposal={handleConfirmProposal} onCancelProposal={handleCancelProposal}
        />

        <ChatComposer
          lane={laneOverride} onLaneChange={setLaneOverride} loading={loading} textareaRef={textareaRef}
          onSendMessage={submit} onStopGeneration={stopGeneration}
          initialPrompt={props.initialPrompt} onConsumeInitialPrompt={props.onConsumeInitialPrompt}
        />
      </section>
    </div>
  );
};
