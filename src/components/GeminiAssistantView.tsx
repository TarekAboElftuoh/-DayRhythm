import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MapPin } from 'lucide-react';
import { getGeminiApiKey } from '../services/geminiClient';
import type { GeminiAssistantViewProps, SidebarTab } from './gemini/types';
import { AssistantHeader } from './gemini/AssistantHeader';
import { WorkspaceSidebar } from './gemini/WorkspaceSidebar';
import { GeminiKeyModal } from './gemini/GeminiKeyModal';
import { ChatMessageList } from './gemini/ChatMessageList';
import { ChatComposer } from './gemini/ChatComposer';
import { useGeminiAssistantController } from './gemini/useGeminiAssistantController';
import { useMobileKeyboardOpen } from '../hooks/useMobileKeyboardOpen';
import { GlassButton } from './ui/GlassButton';
import './GeminiAssistantView.css';

export const GeminiAssistantView: React.FC<GeminiAssistantViewProps> = (props) => {
  const {
    language, activeLocation, needsAuth, authUser, isLoggingIn, calendarEvents, dayTasks,
    memories, lifeProfile, currentSettingsSnapshot, loadingEvents,
    firestoreSynced, onResetChat, onOpenLifeProfile, onAddMemory, onUpdateMemory, onDeleteMemory,
    onRefreshWorkspace, onGoogleSignOut,
  } = props;

  // Presentation-only state stays here; everything else comes from the controller hook.
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('memories');
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const isKeyboardOpen = useMobileKeyboardOpen();

  const {
    engine, changeEngine, laneOverride, setLaneOverride, input, setInput, loading, conn, voice,
    executingProposalId, handleConfirmProposal, handleCancelProposal, textareaRef, scrollContainerRef,
    threadEndRef, userScrolledUpRef, userCoords, gpsStatus, pendingTasks, visibleMessages,
    streamingMsgId, streamStatus, stopGeneration, handleSignInClick, requestBrowserGps,
    sendMessage, submit,
  } = useGeminiAssistantController(props);

  const resetThread = () => {
    setMobilePanelOpen(false);
    stopGeneration();
    // `chat` goes last: it puts the welcome message back.
    for (const lane of ['maps', 'search', 'chat'] as const) onResetChat(lane);
  };
  const gpsCoordsMatch = gpsStatus.match(/^(.*)\((-?\d+\.\d+,\s*-?\d+\.\d+)\)$/);

  const sidebarProps = {
    sidebarTab, setSidebarTab, memories, calendarEvents, dayTasks, pendingTasks,
    lifeProfile, activeLocation, language, firestoreSynced, needsAuth, authUser,
    isLoggingIn, loadingEvents, onOpenLifeProfile, onAddMemory,
    onUpdateMemory, onDeleteMemory, onSignInClick: () => void handleSignInClick(),
    onRefreshWorkspace, onGoogleSignOut,
  };

  return (
    <div data-gemini-active={props.isActive || undefined} data-keyboard-open={isKeyboardOpen} className="mx-auto flex flex-col flex-1 min-h-0 w-full max-w-[1380px] gap-2 lg:gap-4 px-7 sm:px-6 py-2 lg:py-4">
      <AssistantHeader
        engine={engine} onEngineChange={changeEngine} geminiStatus={conn.geminiStatus} onProbe={() => void conn.runGeminiProbe(true)}
        onOpenKey={() => { conn.setApiKeyDraft(getGeminiApiKey()); conn.setKeySaveMessage(null); conn.setShowApiKeyModal(true); }}
        panelOpen={mobilePanelOpen} onTogglePanel={() => setMobilePanelOpen((v) => !v)} onReset={resetThread}
      />

      <GeminiKeyModal open={conn.showApiKeyModal} apiKeyDraft={conn.apiKeyDraft} setApiKeyDraft={conn.setApiKeyDraft} keySaveMessage={conn.keySaveMessage} isProbingKey={conn.isProbingKey} onClose={() => conn.setShowApiKeyModal(false)} onResetApiKey={() => void conn.handleResetApiKey()} onProbe={() => void conn.runGeminiProbe(true)} onSaveApiKey={() => void conn.handleSaveApiKey()} />

      <AnimatePresence initial={false}>
        {mobilePanelOpen && (
          <m.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="lg:hidden flex-1 min-h-0 overflow-y-auto overscroll-contain glass-card rounded-2xl border p-4">
            <WorkspaceSidebar {...sidebarProps} />
          </m.section>
        )}
      </AnimatePresence>

      <div className={`${mobilePanelOpen ? 'hidden lg:grid' : 'grid'} flex-1 min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-12 gap-4`}>
        <section className="lg:col-span-8 flex min-h-0 min-w-0 flex-col overflow-hidden glass-card rounded-2xl border">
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
            engine={engine} visibleMessages={visibleMessages} loading={loading} streamingMsgId={streamingMsgId}
            streamStatusText={streamStatus} scrollContainerRef={scrollContainerRef} threadEndRef={threadEndRef}
            onScroll={() => { const el = scrollContainerRef.current; if (el) userScrolledUpRef.current = el.scrollHeight - el.scrollTop - el.clientHeight > 120; }}
            language={language} activeLocation={activeLocation} lifeProfile={lifeProfile} currentSettingsSnapshot={currentSettingsSnapshot}
            memoriesCount={memories.length} needsAuth={needsAuth} userCoords={userCoords} executingProposalId={executingProposalId}
            onRetryMessage={(p, m) => void sendMessage(p, m, { bypassCache: true })}
            onConfirmProposal={handleConfirmProposal} onCancelProposal={handleCancelProposal}
          />

          <ChatComposer
            engine={engine} lane={laneOverride} onLaneChange={setLaneOverride} loading={loading} input={input} setInput={setInput} textareaRef={textareaRef}
            isListeningVoice={voice.isListeningVoice} voiceNote={voice.voiceNote} onToggleVoiceInput={voice.toggleVoiceInput}
            onStopVoiceIfListening={() => { voice.recognitionRef.current?.abort(); voice.setIsListeningVoice(false); }}
            onSendMessage={submit} onStopGeneration={stopGeneration}
          />
        </section>

        <aside className="hidden lg:block lg:col-span-4 min-h-0 glass-card rounded-2xl border p-4 overflow-y-auto">
          <WorkspaceSidebar {...sidebarProps} />
        </aside>
      </div>
    </div>
  );
};
