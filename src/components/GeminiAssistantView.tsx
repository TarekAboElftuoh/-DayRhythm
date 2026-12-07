import React, { useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { MotionMaxScope } from './ui/MotionMaxScope';
import { MapPin, MessageSquare, PanelLeftOpen, RefreshCw, RotateCcw, Search, WifiOff, Zap } from 'lucide-react';
import { getGeminiApiKey } from '../services/geminiClient';
import type { GeminiAssistantViewProps, SidebarTab } from './gemini/types';
import { WorkspaceSidebar } from './gemini/WorkspaceSidebar';
import { GeminiKeyModal } from './gemini/GeminiKeyModal';
import { ChatMessageList } from './gemini/ChatMessageList';
import { ChatComposer } from './gemini/ChatComposer';
import { useGeminiAssistantController } from './gemini/useGeminiAssistantController';
import { useMobileKeyboardOpen } from '../hooks/useMobileKeyboardOpen';
import { GlassButton } from './ui/GlassButton';

export const GeminiAssistantView: React.FC<GeminiAssistantViewProps> = (props) => {
  const {
    language, activeLocation, needsAuth, authUser, isLoggingIn, calendarEvents, googleTasks,
    memories, memoryCount, lifeProfile, currentSettingsSnapshot, loadingEvents, loadingTasks,
    firestoreSynced, onResetChat, onOpenLifeProfile, onAddMemory, onUpdateMemory, onDeleteMemory,
    onRefreshWorkspace, onGoogleSignOut,
  } = props;

  // Presentation-only state stays here; everything else comes from the controller hook.
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('memories');
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);
  const isKeyboardOpen = useMobileKeyboardOpen();

  const {
    mode, setMode, input, setInput, loading, autoExecute, setAutoExecute, conn, voice,
    executingProposalId, handleConfirmProposal, handleCancelProposal, textareaRef, scrollContainerRef,
    threadEndRef, userScrolledUpRef, userCoords, gpsStatus, pendingTasks, visibleMessages,
    streamingMsgIdByMode, streamStatusByMode, stopGeneration, handleSignInClick, requestBrowserGps,
    sendMessage,
  } = useGeminiAssistantController(props);

  const statusText = conn.geminiStatus.status === 'checking' ? 'جارٍ فحص اتصال Gemini...' : conn.geminiStatus.connected ? 'متصل بـ Gemini ✓' : 'تعذر الاتصال بـ Gemini';
  const statusDotClass = conn.geminiStatus.status === 'checking' ? 'bg-amber-400 animate-pulse' : conn.geminiStatus.connected ? 'bg-[var(--dr-success)]' : 'bg-rose-500';
  const statusTextColor = conn.geminiStatus.status === 'checking' ? 'text-amber-300' : conn.geminiStatus.connected ? 'text-[var(--dr-success)]' : 'text-rose-400';

  const sidebarProps = {
    sidebarTab, setSidebarTab, memories, calendarEvents, googleTasks, pendingTasks,
    lifeProfile, activeLocation, language, firestoreSynced, needsAuth, authUser,
    isLoggingIn, loadingEvents, loadingTasks, onOpenLifeProfile, onAddMemory,
    onUpdateMemory, onDeleteMemory, onSignInClick: () => void handleSignInClick(),
    onRefreshWorkspace, onGoogleSignOut,
  };

  return (
    <MotionMaxScope>
      <div className={`mx-auto max-w-[1380px] px-3 sm:px-6 py-3 sm:py-5 space-y-4 max-lg:flex max-lg:flex-col max-lg:h-[calc(100dvh-61px-env(safe-area-inset-top))] ${isKeyboardOpen ? '' : 'max-md:h-[calc(100dvh-61px-env(safe-area-inset-top)-64px-env(safe-area-inset-bottom))]'} max-lg:overflow-y-auto max-lg:space-y-0 max-lg:gap-2 max-lg:py-2 max-lg:px-2`}>
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3.5 border-b border-white/[0.06] max-lg:gap-2 max-lg:pb-2 max-lg:shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-base sm:text-lg font-bold text-white whitespace-nowrap">شات Gemini</h1>
            <GlassButton variant="ghost" size="sm" onClick={() => void conn.runGeminiProbe(true)} title={conn.geminiStatus.error ? `${conn.geminiStatus.error} — اضغط لإعادة الفحص` : 'اضغط لإعادة فحص اتصال Gemini المباشر'} className="whitespace-nowrap">
              <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} aria-hidden="true" />
              <span className={`font-mono-tabular font-medium ${statusTextColor}`}>{statusText}</span>
              <RefreshCw strokeWidth={1.75} className={`w-4 h-4 text-zinc-500 ${conn.geminiStatus.status === 'checking' ? 'animate-spin text-amber-300' : ''}`} />
            </GlassButton>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 max-lg:hidden">
            <span>مرتبط مباشرة بالدستور الشخصي</span><span aria-hidden="true">·</span>
            <span className="text-zinc-200 font-medium font-mono-tabular">{memoryCount} ذاكرة دائمة نشطة</span><span aria-hidden="true">·</span>
            <span>{firestoreSynced ? 'مزامنة سحابية فورية' : 'حفظ محلي نشط'}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:flex-nowrap max-sm:gap-1.5">
          <div className="flex-1 sm:flex-none grid grid-cols-3 sm:flex items-center p-1 rounded-2xl bg-[var(--bg-surface)] border border-white/[0.06] min-w-0">
            {([{ id: 'chat', label: 'شات', Icon: MessageSquare }, { id: 'maps', label: 'خرائط', Icon: MapPin }, { id: 'search', label: 'بحث', Icon: Search }] as const).map(({ id, label, Icon }) => {
              const active = mode === id;
              return (
                <GlassButton key={id} variant={active ? 'pill-active' : 'pill'} size="sm" onClick={() => setMode(id)} className={`relative max-sm:px-1 min-w-0 whitespace-nowrap ${active ? 'font-bold' : ''}`}>
                  {active && <m.span layoutId="gemini-mode-pill" transition={{ type: 'spring', stiffness: 460, damping: 35 }} className="absolute inset-0 rounded-xl bg-[#7FFFD4]/12 border border-[#7FFFD4]/25" />}
                  <Icon className="relative z-10 w-3.5 h-3.5 shrink-0 max-sm:hidden" /><span className="relative z-10">{label}</span>
                </GlassButton>
              );
            })}
          </div>
          {mode === 'chat' && (
            <GlassButton variant={autoExecute ? 'pill-active' : 'pill'} size="sm" onClick={() => setAutoExecute((v) => !v)} aria-label={autoExecute ? 'التنفيذ الفوري مفعّل' : 'التأكيد اليدوي مفعّل'} className="max-sm:px-2.5 whitespace-nowrap shrink-0 font-semibold">
              <Zap strokeWidth={1.75} className="w-4 h-4" /><span className="max-sm:hidden">{autoExecute ? 'تنفيذ فوري' : 'تأكيد يدوي'}</span>
            </GlassButton>
          )}
          <GlassButton variant={mobilePanelOpen ? 'pill-active' : 'default'} size="sm" onClick={() => setMobilePanelOpen((v) => !v)} aria-label="الذاكرة والتقويم" aria-expanded={mobilePanelOpen} className="lg:hidden max-sm:px-2.5 whitespace-nowrap shrink-0">
            <PanelLeftOpen strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" /><span className="max-sm:hidden">الذاكرة والتقويم</span>
          </GlassButton>
          <GlassButton variant="default" size="sm" onClick={() => { stopGeneration(mode); onResetChat(mode); }} aria-label="محادثة جديدة" className="max-sm:px-2.5 whitespace-nowrap shrink-0">
            <RotateCcw strokeWidth={1.75} className="w-4 h-4" /><span className="max-sm:hidden">{mode === 'chat' ? 'محادثة جديدة' : mode === 'maps' ? 'مسح الخرائط' : 'مسح البحث'}</span>
          </GlassButton>
        </div>
      </header>

      {conn.geminiStatus.status === 'offline' && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 space-y-2.5 text-xs text-rose-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff strokeWidth={1.75} className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="leading-relaxed">{conn.geminiStatus.error || 'تعذر الاتصال بواجهة Google Gemini API حالياً.'}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <GlassButton variant="danger" size="sm" onClick={() => void conn.runGeminiProbe(true)} className="font-semibold whitespace-nowrap">إعادة الفحص الآن</GlassButton>
              <GlassButton variant="primary" size="sm" onClick={() => { conn.setApiKeyDraft(getGeminiApiKey()); conn.setKeySaveMessage(null); conn.setShowApiKeyModal(true); }} className="font-semibold whitespace-nowrap">تغيير مفتاح API</GlassButton>
            </div>
          </div>
        </div>
      )}

      <GeminiKeyModal open={conn.showApiKeyModal} apiKeyDraft={conn.apiKeyDraft} setApiKeyDraft={conn.setApiKeyDraft} keySaveMessage={conn.keySaveMessage} isProbingKey={conn.isProbingKey} onClose={() => conn.setShowApiKeyModal(false)} onResetApiKey={() => void conn.handleResetApiKey()} onProbe={() => void conn.runGeminiProbe(true)} onSaveApiKey={() => void conn.handleSaveApiKey()} />

      <AnimatePresence initial={false}>
        {mobilePanelOpen && (
          <m.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }} className="lg:hidden overflow-hidden rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-4">
            <WorkspaceSidebar {...sidebarProps} />
          </m.section>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 max-lg:flex-1 max-lg:min-h-24 max-lg:flex max-lg:flex-col">
        <section className="lg:col-span-8 flex flex-col rounded-2xl border border-white/[0.06] bg-[var(--bg-surface)] h-[calc(100dvh-235px)] min-h-[430px] lg:h-[calc(100dvh-185px)] max-h-[780px] overflow-hidden min-w-0 max-lg:h-auto max-lg:max-h-none max-lg:min-h-0 max-lg:flex-1 max-lg:[&>form]:shrink-0">
          {mode === 'maps' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-[var(--bg-card)] px-4 py-2 text-xs">
              <div className="flex items-center gap-2 text-zinc-300 min-w-0">
                <MapPin strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" />
                <span className="truncate font-mono-tabular">نقطة البحث: {gpsStatus}</span>
              </div>
              <GlassButton variant="default" size="sm" onClick={requestBrowserGps} className="whitespace-nowrap shrink-0">تحديث GPS</GlassButton>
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

        <aside className="hidden lg:block lg:col-span-4 rounded-2xl border border-white/[0.06] bg-[var(--bg-card)] p-4 overflow-y-auto lg:h-[calc(100dvh-185px)] max-h-[780px]">
          <WorkspaceSidebar {...sidebarProps} />
        </aside>
      </div>
    </div>
    </MotionMaxScope>
  );
};
