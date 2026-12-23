import { useMemo, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type {
  AppLanguage,
  CreativeActivityPlacement, DynamicHabit, GeoLocation, GoogleCalendarEventItem, DayTask,
  LifeProfile, MedicationItem, MemoryItem, PersistedChatMessage, ResolvedHabitPlacement, SettingsSnapshotContext,
} from '../../types/dayrhythm';
import type { AssistantMode } from './types';
import { getAiAccount, isAiAccount } from '../../ai/memory/accountScope';
import { classifyLane } from '../../ai/laneIntent';
import { getRollingContext } from '../../ai/memory/rollingContext';
import { getStyleTone, getStyleExamples } from '../../ai/memory/styleStore';
import { sendChatTurn } from './sendChatTurn';
import { sendGroundedTurn } from './sendGroundedTurn';
import type { useGeminiConnection } from './useGeminiConnection';
import { GeminiTimeoutError } from '../../services/gemini/quotaState';
import { formatGeminiChatError } from './geminiChatErrorHelper';
import { useChatGps } from './useChatGps';
import { OFFLINE_REPLY, pendingStatus } from './engineCopy';

export { useChatGps, type UseChatGpsParams } from './useChatGps';

/** Drops the failed attempt a retry replaces: its error bubble, question and any half-streamed reply. */
export function dropFailedAttempt(list: PersistedChatMessage[], query: string, mode: AssistantMode) {
  const failed = list.findLastIndex((m) => m.error && m.retryPrompt === query && m.mode === mode);
  if (failed < 0) return list;
  const asked = list.slice(0, failed).findLastIndex((m) => m.role === 'user' && m.text === query);
  const partialId = asked < 0 ? undefined : list[asked].id.replace(/^u-/, 'm-');
  return list.filter((m, i) => i !== failed && i !== asked && m.id !== partialId);
}

export interface UseGeminiChatControllerParams {
  input: string;
  setInput: (v: string) => void;
  setLoading: (v: boolean) => void;
  setStreamingMsgId: (id: string | null) => void;
  setStreamStatus: (status: string) => void;
  abortControllerRef: MutableRefObject<AbortController | null>;
  userScrolledUpRef: MutableRefObject<boolean>;
  onGoogleSignIn: () => Promise<void>;
  onChangeMessages: Dispatch<SetStateAction<PersistedChatMessage[]>>;
  activeLocation: GeoLocation;
  userCoords: { lat: number; lng: number };
  setUserCoords: Dispatch<SetStateAction<{ lat: number; lng: number }>>;
  setGpsStatus: Dispatch<SetStateAction<string>>;
  memories: MemoryItem[];
  messages: PersistedChatMessage[];
  lifeProfile: LifeProfile;
  language: AppLanguage;
  contextSummary: string;
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTask[];
  medications: MedicationItem[];
  habits: DynamicHabit[];
  resolvedHabits: ResolvedHabitPlacement[];
  creativePlacements: CreativeActivityPlacement[];
  currentSettingsSnapshot?: SettingsSnapshotContext;
  dayState?: import('../../ai/localReadState').GeminiDayState;
  setGeminiStatus: ReturnType<typeof useGeminiConnection>['setGeminiStatus'];
}

export function useGeminiChatController(p: UseGeminiChatControllerParams) {
  const {
    input, setInput, setLoading, setStreamingMsgId, setStreamStatus, abortControllerRef, userScrolledUpRef,
    onGoogleSignIn, onChangeMessages, activeLocation, userCoords, setUserCoords, setGpsStatus,
    memories, messages, lifeProfile, language, contextSummary, calendarEvents, dayTasks,
    medications, habits, resolvedHabits, creativePlacements, currentSettingsSnapshot, setGeminiStatus,
  } = p;

  const settle = () => {
    abortControllerRef.current = null;
    setLoading(false);
    setStreamingMsgId(null);
    setStreamStatus('');
  };
  const stopGeneration = () => { abortControllerRef.current?.abort(); settle(); };

  const handleSignInClick = async () => {
    try {
      await onGoogleSignIn();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google';
      onChangeMessages((prev) => [...prev, { id: `auth-err-${Date.now()}`, role: 'model', mode: 'chat', text: msg, error: true }]);
    }
  };

  const { requestBrowserGps, resolveFreshGpsCoords } = useChatGps({ activeLocation, userCoords, setUserCoords, setGpsStatus });

  const serializedMemories = useMemo(
    () => memories.map((m) => ({ id: m.id, category: m.category, ruleText: m.ruleText, source: m.source })),
    [memories]
  );

  const sendMessage = async (
    overrideText?: string,
    forcedLane?: AssistantMode,
    options?: { bypassCache?: boolean; queuedId?: string }
  ) => {
    const query = (overrideText ?? input).trim();
    if (!query || abortControllerRef.current) return;
    const account = getAiAccount();
    const activeMode = forcedLane ?? classifyLane(query);
    const updateMessages: typeof onChangeMessages = (action) => {
      onChangeMessages((prev) => isAiAccount(account) ? (typeof action === 'function' ? action(prev) : action) : prev);
    };
    const bypassCache = Boolean(options?.bypassCache);
    userScrolledUpRef.current = false;
    const userMsg: PersistedChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      mode: activeMode,
      text: query,
      createdAtIso: new Date().toISOString(),
    };

    // bypassCache marks a button press (retry or refresh); only a failed attempt is replaced.
    const withoutFailed = (list: PersistedChatMessage[]) =>
      options?.bypassCache ? dropFailedAttempt(list, query, activeMode) : list;

    if (options?.queuedId) {
      const placeholderId = `q-${options.queuedId}`;
      updateMessages((prev) => prev.filter((m) => m.id !== placeholderId));
    } else {
      updateMessages((prev) => [...withoutFailed(prev), userMsg]);
    }
    if (!overrideText) setInput('');
    setLoading(true);
    setStreamStatus(pendingStatus(activeMode));

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let hangTimedOut = false;
    let hangTimeoutId: number | undefined;
    const startHangTimeout = () => {
      hangTimeoutId = window.setTimeout(() => { hangTimedOut = true; controller.abort(); }, 45_000);
    };
    const startedAt = Date.now();
    const normalizedQueryKey = query.replace(/\s+/g, ' ').toLowerCase();

    const signal = AbortSignal.any([controller.signal, account.signal]);
    const streamId = userMsg.id.replace(/^u-/, 'm-');
    const shared = {
      query, normalizedQueryKey, bypassCache, streamId, startedAt,
      activeLocation, lifeProfile, serializedMemories, memoriesCount: memories.length,
      onChangeMessages: updateMessages,
      setStreamStatus: (status: string) => {
        if (!signal.aborted) setStreamStatus(status);
      },
      setStreamingMsgId: (id: string | null) => {
        if (!signal.aborted) setStreamingMsgId(id);
      },
      setGeminiStatus: (next: Parameters<typeof setGeminiStatus>[0]) => { if (!signal.aborted) setGeminiStatus(next); },
    };
    try {
      if (navigator.onLine === false) {
        updateMessages((prev) => [...prev, {
          id: streamId, role: 'model', mode: activeMode, text: OFFLINE_REPLY, createdAtIso: new Date().toISOString(),
        }]);
        return;
      }
      startHangTimeout();
      if (activeMode === 'chat') {
        const memoryContext = [getRollingContext()?.summary?.slice(0, 600), getStyleTone()?.slice(0, 300),
          ...getStyleExamples().slice(0, 3).map(({ in: text, tool, args }) => JSON.stringify({ text, tool, args }).slice(0, 420))];
        await sendChatTurn({
          ...shared, signal, messages: withoutFailed(messages), language,
          contextSummary, learnedContext: memoryContext.filter(Boolean).join('\n'),
          calendarEvents, dayTasks, medications, habits, resolvedHabits, creativePlacements,
          currentSettingsSnapshot, dayState: p.dayState,
        });
      } else {
        const coords = activeMode === 'maps' ? await resolveFreshGpsCoords() : userCoords;
        signal.throwIfAborted();
        await sendGroundedTurn({ ...shared, mode: activeMode, signal, coords, contextSummary });
      }
    } catch (err: unknown) {
      if (!isAiAccount(account)) return;
      if (err instanceof DOMException && err.name === 'AbortError' && !hangTimedOut) return;
      const { errMsg, isTransientRate } = formatGeminiChatError(err, hangTimedOut);
      const reachable = isTransientRate || hangTimedOut || err instanceof GeminiTimeoutError;
      setGeminiStatus((prev) => ({
        ...prev,
        ok: reachable,
        connected: reachable,
        status: reachable ? 'degraded' : 'offline',
        error: errMsg,
        checkedAtIso: new Date().toISOString(),
      }));
      updateMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'model',
          mode: activeMode,
          text: errMsg,
          createdAtIso: new Date().toISOString(),
          error: true,
          retryPrompt: query,
        },
      ]);
    } finally {
      window.clearTimeout(hangTimeoutId);
      if (abortControllerRef.current === controller) settle();
    }
  };

  return { stopGeneration, handleSignInClick, requestBrowserGps, sendMessage };
}
