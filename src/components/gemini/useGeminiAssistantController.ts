import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sortChatMessagesChronologically } from '../../services/apiClient';
import type { GeminiAssistantViewProps, LaneOverride } from './types';
import { readChatOfflineQueue, writeChatOfflineQueue } from './chatHelpers';
import { useProposalActions } from './useProposalActions';
import { useGeminiConnection } from './useGeminiConnection';
import { useGeminiScrollAndAutoSend } from './useGeminiScrollAndAutoSend';
import { getAiAccount, isAiAccount } from '../../ai/memory/accountScope';
import { confirmedAssistantProposal } from './assistantLearning';
import { useGeminiChatController } from './useGeminiChatController';

/**
 * Non-UI state and message-handling for the Gemini assistant view:
 * one thread's draft/loading/streaming, offline-queue flushing, scroll/autosend wiring and chat actions.
 * Presentation stays in GeminiAssistantView.
 */
export function useGeminiAssistantController(props: GeminiAssistantViewProps) {
  const {
    isActive, language, activeLocation, contextSummary, calendarEvents, dayTasks, medications,
    creativePlacements, habits = [], resolvedHabits = [], messages, onChangeMessages, onGoogleSignIn,
    onExecuteCalendarActions, onExecuteTaskActions, onExecuteMedicationActions, onExecuteCreativeActions,
    onExecuteHabitActions, onApplyProfileUpdates, onApplyAppSettings, onApplySettingsPatch,
    currentSettingsSnapshot, onExecuteMemoryActions, initialPrompt, onConsumeInitialPrompt,
    memories, lifeProfile, runtimeActions,
  } = props;

  const [laneOverride, setLaneOverride] = useState<LaneOverride | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState('');

  const conn = useGeminiConnection(isActive);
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
    initialPrompt,
    onConsumeInitialPrompt,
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
    setGeminiStatus: conn.setGeminiStatus,
  });

  const sendMessageRef = useRef(sendMessage);
  sendMessageRef.current = sendMessage;

  /** Composer and chips: the picked lane covers this one message, then routing is automatic again. */
  const submit = (text?: string) => {
    if (abortControllerRef.current || !(text ?? input).trim()) return;
    setLaneOverride(null);
    void sendMessage(text, laneOverride ?? undefined);
  };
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
    laneOverride, setLaneOverride, input, setInput, loading,
    conn, executingProposalId, handleConfirmProposal, handleCancelProposal,
    textareaRef, scrollContainerRef, threadEndRef, userScrolledUpRef,
    userCoords, gpsStatus, pendingTasks, visibleMessages,
    streamingMsgId, streamStatus,
    stopGeneration, handleSignInClick, requestBrowserGps, sendMessage, submit,
  };
}
