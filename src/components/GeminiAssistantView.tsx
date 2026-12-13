import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MotionMaxScope } from './ui/MotionMaxScope';
import { MapPin, MessageSquare, PanelLeftOpen, RefreshCw, RotateCcw, Search, WifiOff } from 'lucide-react';
import { getGeminiApiKey } from '../services/geminiClient';
import type { GeminiAssistantViewProps, SidebarTab } from './gemini/types';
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
    mode, setMode, input, setInput, loading, conn, voice,
    executingProposalId, handleConfirmProposal, handleCancelProposal, textareaRef, scrollContainerRef,
    threadEndRef, userScrolledUpRef, userCoords, gpsStatus, pendingTasks, visibleMessages,
    streamingMsgIdByMode, streamStatusByMode, stopGeneration, handleSignInClick, requestBrowserGps,
    sendMessage,
  } = useGeminiAssistantController(props);

  const isChecking = conn.geminiStatus.status === 'checking';
  const isOffline = conn.geminiStatus.status === 'offline';
  const statusText = isChecking ? 'جارٍ الفحص' : conn.geminiStatus.connected ? 'متصل' : 'غير متصل';
  const statusDotClass = isChecking ? 'bg-amber-400 animate-pulse' : conn.geminiStatus.connected ? 'bg-[var(--dr-success)]' : 'bg-rose-500';
  const statusTextColor = isChecking
    ? 'text-amber-300 [html.theme-sun_&]:text-amber-700'
    : conn.geminiStatus.connected
      ? 'text-[var(--dr-success)]'
      : 'text-rose-400 [html.theme-sun_&]:text-rose-600';
  const resetLabel = mode === 'chat' ? 'محادثة جديدة' : mode === 'maps' ? 'مسح الخرائط' : 'مسح البحث';
  const gpsCoordsMatch = gpsStatus.match(/^(.*)\((-?\d+\.\d+,\s*-?\d+\.\d+)\)$/);

  const sidebarProps = {
    sidebarTab, setSidebarTab, memories, calendarEvents, dayTasks, pendingTasks,
    lifeProfile, activeLocation, language, firestoreSynced, needsAuth, authUser,
    isLoggingIn, loadingEvents, onOpenLifeProfile, onAddMemory,
    onUpdateMemory, onDeleteMemory, onSignInClick: () => void handleSignInClick(),
    onRefreshWorkspace, onGoogleSignOut,
  };

  return (
    <MotionMaxScope>
      <div data-gemini-active={props.isActive || undefined} data-keyboard-open={isKeyboardOpen} className="mx-auto flex flex-col flex-1 min-h-0 w-full max-w-[1380px] gap-2 lg:gap-4 px-3 sm:px-6 py-2 lg:py-4">
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between shrink-0 gap-2 pb-2 lg:gap-3 lg:pb-4 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h1 className="text-base sm:text-lg font-bold text-[var(--text-primary)] whitespace-nowrap">
              مساعد <bdi dir="ltr">Gemini</bdi>
            </h1>
            <GlassButton
              variant="ghost"
              size="sm"
              onClick={() => void conn.runGeminiProbe(true)}
              title={conn.geminiStatus.error ? `${conn.geminiStatus.error} — اضغط لإعادة الفحص` : 'إعادة فحص الاتصال'}
              className="whitespace-nowrap"
            >
              {isOffline ? (
                <WifiOff strokeWidth={1.75} className="w-3.5 h-3.5 shrink-0 text-rose-400 [html.theme-sun_&]:text-rose-600" aria-hidden="true" />
              ) : (
                <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} aria-hidden="true" />
              )}
              <span role={isOffline ? 'status' : undefined} className={`font-medium ${statusTextColor}`}>{statusText}</span>
              <RefreshCw strokeWidth={1.75} className={`w-3.5 h-3.5 text-[var(--text-muted)] ${isChecking ? 'animate-spin text-amber-300' : ''}`} aria-hidden="true" />
            </GlassButton>
            {isOffline && (
              <GlassButton
                variant="default"
                size="sm"
                onClick={() => { conn.setApiKeyDraft(getGeminiApiKey()); conn.setKeySaveMessage(null); conn.setShowApiKeyModal(true); }}
                className="font-semibold whitespace-nowrap text-xs"
              >
                مفتاح <bdi dir="ltr">API</bdi>
              </GlassButton>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:flex-nowrap max-sm:gap-1.5">
          <div role="tablist" aria-label="وضع المساعد" className="flex-1 sm:flex-none grid grid-cols-3 sm:flex items-center p-1 rounded-2xl bg-[var(--bg-surface)] border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] min-w-0">
            {([{ id: 'chat', label: 'محادثة', Icon: MessageSquare }, { id: 'maps', label: 'خرائط', Icon: MapPin }, { id: 'search', label: 'بحث', Icon: Search }] as const).map(({ id, label, Icon }) => {
              const active = mode === id;
              return (
                <button key={id} type="button" role="tab" aria-selected={active} onClick={() => setMode(id)} className={`relative flex min-h-[44px] sm:min-h-[34px] items-center justify-center gap-1.5 rounded-xl px-1.5 sm:px-3 py-1 text-xs cursor-pointer transition-colors whitespace-nowrap select-none min-w-0 ${active ? 'text-[var(--dr-aqua)] [html.theme-sun_&]:text-[var(--sun-accent-ink)] font-bold' : 'font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] [html.theme-sun_&]:hover:bg-[var(--sun-hover)]'}`}>
                  {active && <m.span layoutId="gemini-mode-pill" transition={{ type: 'spring', stiffness: 460, damping: 35 }} className="pointer-events-none absolute inset-0 rounded-xl bg-[var(--dr-aqua)]/15 border border-[var(--dr-aqua)]" />}
                  <Icon strokeWidth={1.75} className="relative z-10 w-3.5 h-3.5 shrink-0" aria-hidden="true" /><span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
          <GlassButton variant={mobilePanelOpen ? 'pill-active' : 'default'} size="sm" onClick={() => setMobilePanelOpen((v) => !v)} aria-label="الذاكرة والتقويم" aria-expanded={mobilePanelOpen} className="lg:hidden max-sm:min-w-[44px] max-sm:px-0 whitespace-nowrap shrink-0">
            <PanelLeftOpen strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" /><span className="max-sm:hidden">الذاكرة والتقويم</span>
          </GlassButton>
          <GlassButton variant="default" size="sm" onClick={() => { stopGeneration(mode); onResetChat(mode); }} aria-label={resetLabel} className="max-sm:min-w-[44px] max-sm:px-0 whitespace-nowrap shrink-0">
            <RotateCcw strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" /><span className="max-sm:hidden">{resetLabel}</span>
          </GlassButton>
        </div>
      </header>

      <GeminiKeyModal open={conn.showApiKeyModal} apiKeyDraft={conn.apiKeyDraft} setApiKeyDraft={conn.setApiKeyDraft} keySaveMessage={conn.keySaveMessage} isProbingKey={conn.isProbingKey} onClose={() => conn.setShowApiKeyModal(false)} onResetApiKey={() => void conn.handleResetApiKey()} onProbe={() => void conn.runGeminiProbe(true)} onSaveApiKey={() => void conn.handleSaveApiKey()} />

      <AnimatePresence initial={false}>
        {mobilePanelOpen && (
          <m.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }} className="lg:hidden max-h-[35%] overflow-y-auto glass-card rounded-2xl border p-4">
            <WorkspaceSidebar {...sidebarProps} />
          </m.section>
        )}
      </AnimatePresence>

      <div className="grid flex-1 min-h-0 grid-cols-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-12 gap-4">
        <section className="lg:col-span-8 flex min-h-0 min-w-0 flex-col overflow-hidden glass-card rounded-2xl border">
          {mode === 'maps' && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-card)] px-4 py-2 text-xs">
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
          )}

          <ChatMessageList
            mode={mode} visibleMessages={visibleMessages} loading={loading} streamingMsgId={streamingMsgIdByMode[mode]}
            streamStatusText={streamStatusByMode[mode]} scrollContainerRef={scrollContainerRef} threadEndRef={threadEndRef}
            onScroll={() => { const el = scrollContainerRef.current; if (el) userScrolledUpRef.current = el.scrollHeight - el.scrollTop - el.clientHeight > 120; }}
            language={language} activeLocation={activeLocation} lifeProfile={lifeProfile} currentSettingsSnapshot={currentSettingsSnapshot}
            memoriesCount={memories.length} needsAuth={needsAuth} userCoords={userCoords} executingProposalId={executingProposalId}
            onRetryMessage={(p, m) => void sendMessage(p, m, { bypassCache: true })}
            onConfirmProposal={handleConfirmProposal} onCancelProposal={handleCancelProposal}
          />

          <ChatComposer
            mode={mode} loading={loading} input={input} setInput={setInput} textareaRef={textareaRef}
            isListeningVoice={voice.isListeningVoice} voiceNote={voice.voiceNote} onToggleVoiceInput={voice.toggleVoiceInput}
            onStopVoiceIfListening={() => { if (voice.isListeningVoice) { voice.recognitionRef.current?.stop(); voice.setIsListeningVoice(false); } }}
            onSendMessage={(text) => void sendMessage(text)} onStopGeneration={() => stopGeneration(mode)}
          />
        </section>

        <aside className="hidden lg:block lg:col-span-4 min-h-0 glass-card rounded-2xl border p-4 overflow-y-auto">
          <WorkspaceSidebar {...sidebarProps} />
        </aside>
      </div>
    </div>
    </MotionMaxScope>
  );
};
