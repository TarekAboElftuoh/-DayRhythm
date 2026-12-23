import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sortChatMessagesChronologically } from '../../services/apiClient';
import { setProviderMode, type AiProviderMode } from '../../ai/providerMode';
import type { GeminiAssistantViewProps, LaneOverride } from './types';
import { readChatOfflineQueue, writeChatOfflineQueue } from './chatHelpers';
import { useVoiceInput } from './useVoiceInput';
import { useProposalActions } from './useProposalActions';
import { useGeminiConnection } from './useGeminiConnection';
import { useGeminiScrollAndAutoSend } from './useGeminiScrollAndAutoSend';
import { getAiAccount, isAiAccount } from '../../ai/memory/accountScope';
import { confirmedAssistantProposal } from './assistantLearning';
import { useGeminiChatController } from './useGeminiChatController';
import { useProviderMode } from './useProviderMode';

/**
 * Non-UI state and message-handling for the Gemini assistant view:
 * engine choice, one thread's draft/loading/streaming, voice-result
 * routing, offline-queue flushing, scroll/autosend wiring and chat actions.
 * Presentation stays in GeminiAssistantView.
 */
export function useGeminiAssistantController(props: GeminiAssistantViewProps) {
  const {
    isActive, language, activeLocation, contextSummary, calendarEvents, dayTasks, medications,
    creativePlacements, habits = [], resolvedHabits = [], messages, onChangeMessages, onGoogleSignIn,
    onExecuteCalendarActions, onExecuteTaskActions, onExecuteMedicationActions, onExecuteCreativeActions,
    onExecuteHabitActions, onApplyProfileUpdates, onApplyAppSettings, onApplySettingsPatch,
    currentSettingsSnapshot, onExecuteMemoryActions, initialPrompt, onConsumeInitialPrompt,
    autoStartVoice, onConsumeAutoStartVoice, memories, lifeProfile, runtimeActions,
  } = props;

  const engine = useProviderMode();
  const [laneOverride, setLaneOverride] = useState<LaneOverride | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState('');

  const conn = useGeminiConnection(isActive);
  const voice = useVoiceInput({ language, input, setInput });
  const { executingProposalId, handleConfirmProposal, handleCancelProposal } = useProposalActions({
    lifeProfile, currentSettingsSnapshot, onApplySettingsPatch, onApplyAppSettings,
    onApplyProfileUpdates, onExecuteMemoryActions, onExecuteCalendarActions, onExecuteTaskActions,
    onExecuteMedicationActions, onExecuteCreativeActions, onExecuteHabitActions, onChangeMessages, runtimeActions,
    onConfirmed: (id, proposal) => confirmedAssistantProposal(id, proposal, messages),
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const userScrolledUpRef = useRef(false);
  const [userCoords, setUserCoords] = useState({ lat: activeLocation.lat, lng: activeLocation.lng });
  const [gpsStatus, setGpsStatus] = useState<string>(activeLocation.nameAr);

  const { focusComposerInput, scrollThreadToBottom } = useGeminiScrollAndAutoSend({
    isActive,
    input,
    setInput,
    messages,
    loading,
    streamingMsgId,
    activeLocation,
    setUserCoords,
    setGpsStatus,
    abortControllerRef,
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
    input,
    setInput,
    setLoading,
    setStreamingMsgId,
    setStreamStatus,
    abortControllerRef,
    userScrolledUpRef,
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
    dayTasks,
    medications,
    habits,
    resolvedHabits,
    creativePlacements,
    currentSettingsSnapshot,
    dayState: props.dayState,
    onLogTierZeroWater: props.onLogTierZeroWater,
    setGeminiStatus: conn.setGeminiStatus,
  });

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  /** Composer, chips and voice: the picked lane covers this one message, then routing is automatic again. */
  const submit = (text?: string) => {
    if (abortControllerRef.current || !(text ?? input).trim()) return;
    setLaneOverride(null);
    void sendMessage(text, laneOverride ?? undefined);
  };
  const submitRef = useRef(submit);
  submitRef.current = submit;

  const changeEngine = (next: AiProviderMode) => {
    if (!setProviderMode(next)) return;
    if (next === 'local') {
      stopGeneration();
      setLaneOverride(null);
    } else if (engine === 'local') void conn.runGeminiProbe(true);
  };

  // Route spoken input from the global voice event into the chat.
  useEffect(() => {
    const onVoice = (ev: Event) => {
      const detail = (ev as CustomEvent<{ text?: string; error?: string }>).detail || {};
      voice.setVoiceNote('');
      if (detail.text && detail.text.trim()) {
        const combined = [voice.voiceBaseInputRef.current, detail.text.trim()].filter(Boolean).join(' ');
        voice.voiceBaseInputRef.current = '';
        // A running turn keeps the composer, so the words wait in the draft instead of getting lost.
        if (abortControllerRef.current) setInput(combined);
        else submitRef.current(combined);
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
      const account = getAiAccount();
      try {
        for (const item of queue) {
          if (!isAiAccount(account) || !readChatOfflineQueue().some(({ id }) => id === item.id)) break;
          writeChatOfflineQueue(readChatOfflineQueue().filter((q) => q.id !== item.id));
          await sendMessageRef.current(item.text, item.mode, { queuedId: item.id });
        }
      } finally { flushing = false; }
    };
    const startTimer = window.setTimeout(() => void flush(), 2500);
    window.addEventListener('online', flush);
    return () => { window.clearTimeout(startTimer); window.removeEventListener('online', flush); };
  }, []);

  const pendingTasks = useMemo(() => dayTasks.filter((t) => !t.completed), [dayTasks]);
  const visibleMessages = useMemo(() => sortChatMessagesChronologically(messages), [messages]);

  return {
    engine, changeEngine, laneOverride, setLaneOverride, input, setInput, loading,
    conn, voice, executingProposalId, handleConfirmProposal, handleCancelProposal,
    textareaRef, scrollContainerRef, threadEndRef, userScrolledUpRef,
    userCoords, gpsStatus, pendingTasks, visibleMessages,
    streamingMsgId, streamStatus,
    stopGeneration, handleSignInClick, requestBrowserGps, sendMessage, submit,
  };
}
