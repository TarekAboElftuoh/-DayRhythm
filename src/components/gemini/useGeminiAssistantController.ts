import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sortChatMessagesChronologically } from '../../services/apiClient';
import type { AssistantMode, GeminiAssistantViewProps } from './types';
import { readChatOfflineQueue, writeChatOfflineQueue } from './chatHelpers';
import { useVoiceInput } from './useVoiceInput';
import { useProposalActions } from './useProposalActions';
import { useGeminiConnection } from './useGeminiConnection';
import { useGeminiScrollAndAutoSend } from './useGeminiScrollAndAutoSend';
import { useGeminiChatController } from './useGeminiChatController';
import { persistedSetter, saveFlag } from '../../utils/persistedSetter';

/**
 * Non-UI state and message-handling for the Gemini assistant view:
 * mode, per-mode drafts/loading/streaming, auto-execute flag, voice-result
 * routing, offline-queue flushing, scroll/autosend wiring and chat actions.
 * Presentation stays in GeminiAssistantView.
 */
export function useGeminiAssistantController(props: GeminiAssistantViewProps) {
  const {
    isActive, language, activeLocation, contextSummary, calendarEvents, googleTasks, medications,
    creativePlacements, habits = [], resolvedHabits = [], messages, onChangeMessages, onGoogleSignIn,
    onExecuteCalendarActions, onExecuteTaskActions, onExecuteMedicationActions, onExecuteCreativeActions,
    onExecuteHabitActions, onApplyProfileUpdates, onApplyAppSettings, onApplySettingsPatch,
    currentSettingsSnapshot, onExecuteMemoryActions, initialPrompt, onConsumeInitialPrompt,
    autoStartVoice, onConsumeAutoStartVoice, memories, lifeProfile,
  } = props;

  const [mode, setMode] = useState<AssistantMode>('chat');
  const [draftsByMode, setDraftsByMode] = useState<Record<AssistantMode, string>>({ chat: '', maps: '', search: '' });
  const [loadingByMode, setLoadingByMode] = useState<Record<AssistantMode, boolean>>({ chat: false, maps: false, search: false });
  const [streamingMsgIdByMode, setStreamingMsgIdByMode] = useState<Record<AssistantMode, string | null>>({ chat: null, maps: null, search: null });
  const [streamStatusByMode, setStreamStatusByMode] = useState<Record<AssistantMode, string>>({ chat: '', maps: '', search: '' });

  const [autoExecute, rawSetAutoExecute] = useState<boolean>(() => {
    try { const s = localStorage.getItem('dayrhythm_chat_auto_execute'); return s === null ? true : s === '1'; } catch { return true; }
  });
  const autoExecuteRef = useRef(autoExecute);
  const [setAutoExecute] = useState(() => persistedSetter<boolean>(rawSetAutoExecute, (v) => {
    autoExecuteRef.current = v;
    saveFlag('dayrhythm_chat_auto_execute')(v);
  }));

  const input = draftsByMode[mode];
  const loading = loadingByMode[mode];
  const setInputForMode = useCallback((m: AssistantMode, v: string) => setDraftsByMode((p) => ({ ...p, [m]: v })), []);
  const setInput = useCallback((v: string) => setDraftsByMode((p) => ({ ...p, [mode]: v })), [mode]);

  const conn = useGeminiConnection(isActive);
  const voice = useVoiceInput({ language, input, setInput });
  const { executingProposalId, handleConfirmProposal, handleCancelProposal } = useProposalActions({
    lifeProfile, currentSettingsSnapshot, onApplySettingsPatch, onApplyAppSettings,
    onApplyProfileUpdates, onExecuteMemoryActions, onExecuteCalendarActions, onExecuteTaskActions,
    onExecuteMedicationActions, onExecuteCreativeActions, onExecuteHabitActions, onChangeMessages,
  });

  const abortControllersRef = useRef<Record<AssistantMode, AbortController | null>>({ chat: null, maps: null, search: null });
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const userScrolledUpRef = useRef(false);
  const [userCoords, setUserCoords] = useState({ lat: activeLocation.lat, lng: activeLocation.lng });
  const [gpsStatus, setGpsStatus] = useState<string>(activeLocation.nameAr);

  const { focusComposerInput, scrollThreadToBottom } = useGeminiScrollAndAutoSend({
    isActive,
    mode,
    setMode,
    input,
    setInputForMode,
    messages,
    loading,
    streamingMsgIdByMode,
    activeLocation,
    setUserCoords,
    setGpsStatus,
    abortControllersRef,
    textareaRef,
    scrollContainerRef,
    userScrolledUpRef,
    recognitionRef: voice.recognitionRef,
    toggleVoiceInput: voice.toggleVoiceInput,
    setVoiceNote: voice.setVoiceNote,
    initialPrompt,
    onConsumeInitialPrompt,
    autoStartVoice,
    onConsumeAutoStartVoice,
  });

  const { stopGeneration, handleSignInClick, requestBrowserGps, sendMessage } = useGeminiChatController({
    mode,
    draftsByMode,
    loadingByMode,
    setInputForMode,
    setLoadingByMode,
    setStreamingMsgIdByMode,
    setStreamStatusByMode,
    abortControllersRef,
    userScrolledUpRef,
    autoExecuteRef,
    onGoogleSignIn,
    onChangeMessages,
    activeLocation,
    userCoords,
    setUserCoords,
    setGpsStatus,
    memories,
    messages,
    lifeProfile,
    language,
    contextSummary,
    calendarEvents,
    googleTasks,
    medications,
    habits,
    resolvedHabits,
    creativePlacements,
    currentSettingsSnapshot,
    setGeminiStatus: conn.setGeminiStatus,
    handleConfirmProposal,
  });

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  // Route spoken input from the global voice event into the chat.
  useEffect(() => {
    const onVoice = (ev: Event) => {
      const detail = (ev as CustomEvent<{ text?: string; error?: string }>).detail || {};
      voice.setVoiceNote('');
      if (detail.text && detail.text.trim()) {
        const combined = [voice.voiceBaseInputRef.current, detail.text.trim()].filter(Boolean).join(' ');
        voice.voiceBaseInputRef.current = '';
        setMode('chat');
        void sendMessageRef.current(combined, 'chat');
      } else if (detail.error) {
        voice.setVoiceNote(detail.error);
        window.setTimeout(() => voice.setVoiceNote(''), 3500);
      }
    };
    window.addEventListener('dayrhythm:voice-result', onVoice);
    return () => window.removeEventListener('dayrhythm:voice-result', onVoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Replay queued offline messages once the app is online.
  useEffect(() => {
    let flushing = false;
    const flush = async () => {
      if (flushing || navigator.onLine === false) return;
      const queue = readChatOfflineQueue();
      if (queue.length === 0) return;
      flushing = true;
      try {
        for (const item of queue) {
          writeChatOfflineQueue(readChatOfflineQueue().filter((q) => q.id !== item.id));
          await sendMessageRef.current(item.text, item.mode, { queuedId: item.id });
        }
      } finally { flushing = false; }
    };
    const startTimer = window.setTimeout(() => void flush(), 2500);
    window.addEventListener('online', flush);
    return () => { window.clearTimeout(startTimer); window.removeEventListener('online', flush); };
  }, []);

  const pendingTasks = useMemo(() => googleTasks.filter((t) => t.status !== 'completed'), [googleTasks]);
  const visibleMessages = useMemo(() => sortChatMessagesChronologically(messages.filter((m) => m.mode === mode)), [messages, mode]);

  return {
    mode, setMode, input, setInput, loading, autoExecute, setAutoExecute,
    conn, voice, executingProposalId, handleConfirmProposal, handleCancelProposal,
    textareaRef, scrollContainerRef, threadEndRef, userScrolledUpRef,
    userCoords, gpsStatus, pendingTasks, visibleMessages,
    streamingMsgIdByMode, streamStatusByMode,
    stopGeneration, handleSignInClick, requestBrowserGps, sendMessage,
  };
}
