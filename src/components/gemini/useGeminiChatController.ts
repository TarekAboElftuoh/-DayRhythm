import { useEffect, useMemo, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type {
  AppLanguage,
  CreativeActivityPlacement, DynamicHabit, GeoLocation, GoogleCalendarEventItem, DayTask,
  LifeProfile, MedicationItem, MemoryItem, PersistedChatMessage, ResolvedHabitPlacement, SettingsSnapshotContext,
} from '../../types/dayrhythm';
import type { AssistantMode } from './types';
import { getAiAccount, isAiAccount } from '../../ai/memory/accountScope';
import { classifyLane } from '../../ai/router/laneIntent';
import { routeProviderTurn } from '../../ai/providerRouter';
import { getLocalBrain, LOCAL_GATES, type LocalBrainReply } from '../../ai/local/localBrain';
import { recentPairs } from '../../ai/local/localChat';
import { completeRequest } from '../../ai/local/localFollowUp';
import { replyMessages } from '../../ai/local/localMulti';
import { splitClauses, tierZeroTurn } from '../../ai/router/multiIntent';
import { laneForLocal } from '../../ai/local/localLane';
import { LLM_TIMEOUT_MS } from '../../ai/local/llmClient';
import { refreshLocalPacks } from '../../ai/local/localPacks';
import { getRollingContext } from '../../ai/memory/rollingContext';
import { getStyleTone, getStyleExamples } from '../../ai/memory/styleStore';
import { DEFAULT_TZ } from '../../engines/prayerEngine';
import { runAssistantTierZero } from './runAssistantTierZero';
import { sendChatTurn } from './sendChatTurn';
import { sendGroundedTurn } from './sendGroundedTurn';
import type { useGeminiConnection } from './useGeminiConnection';
import { formatGeminiChatError } from './geminiChatErrorHelper';
import { useChatGps } from './useChatGps';
import { pendingStatus, unavailableText } from './engineCopy';
import { readAssistantEngine } from './useProviderMode';

export { useChatGps, type UseChatGpsParams } from './useChatGps';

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
  /** Kept for the caller, never used here: a cup of water waits for approval like any other change. */
  onLogTierZeroWater?: () => boolean;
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

  const { requestBrowserGps, resolveFreshGpsCoords } = useChatGps({
    activeLocation,
    userCoords,
    setUserCoords,
    setGpsStatus,
  });

  useEffect(() => { void refreshLocalPacks(); }, []);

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
    const engine = readAssistantEngine(account);
    // «بالليل» after «الصبح ولا بالليل؟» completes the earlier command; Gemini already has the history for that.
    const request = engine === 'cloud' || forcedLane ? query : completeRequest(messages, query) ?? query;
    const guessedLane = classifyLane(request);
    const activeMode = forcedLane ?? (engine === 'local' ? laneForLocal(request, guessedLane) : guessedLane);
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

    if (options?.queuedId) {
      const placeholderId = `q-${options.queuedId}`;
      updateMessages((prev) => prev.filter((m) => m.id !== placeholderId));
    } else {
      updateMessages((prev) => [...prev, userMsg]);
    }
    if (!overrideText) setInput('');
    setLoading(true);
    setStreamStatus(pendingStatus(engine, activeMode));

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let hangTimedOut = false;
    let hangTimeoutId: number | undefined;
    const startHangTimeout = (ms = 45_000) => {
      window.clearTimeout(hangTimeoutId);
      hangTimeoutId = window.setTimeout(() => { hangTimedOut = true; controller.abort(); }, ms);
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
      const timeZone = p.dayState?.timeZone ?? activeLocation.timeZone ?? lifeProfile.currentTimeZone ?? DEFAULT_TZ;
      const online = navigator.onLine !== false;
      const tierZero = (text: string) => runAssistantTierZero(text, streamId, timeZone, p.dayState);
      const local = activeMode === 'chat' ? getLocalBrain({
        text: request, timeZone, day: p.dayState, settingsSnapshot: currentSettingsSnapshot ?? { lifeProfile },
        events: calendarEvents, tasks: dayTasks, medications, habits, resolvedHabits, memories,
        creative: creativePlacements.map(({ activity }) => activity),
        chat: engine === 'local' ? recentPairs(messages) : undefined, tierZero,
      }) : undefined;
      // Two prompts may run: routing then the chat reply, or one per half of a two-command message.
      startHangTimeout(engine !== 'cloud' && local?.answer ? LLM_TIMEOUT_MS * (engine === 'local' || splitClauses(request) ? 2 : 1) + 5_000 : undefined);
      const result = await routeProviderTurn<LocalBrainReply | null, typeof shared>({
        mode: engine, lane: activeMode, online,
        context: shared, signal, local,
        // A lane picked by hand is not a command. No cup logger is passed: every change waits for approval.
        tierZero: () => forcedLane && forcedLane !== 'chat' ? undefined
          : tierZeroTurn(request, tierZero),
        cloud: async (cloudTurn, requestSignal, onTextStarted) => {
          startHangTimeout();
          if (activeMode === 'chat') {
            const memoryContext = [getRollingContext()?.summary, getStyleTone(),
              ...getStyleExamples().slice(0, 3).map(({ in: text, tool, args }) => JSON.stringify({ text, tool, args }).slice(0, 420))];
            await sendChatTurn({
              ...cloudTurn, signal: requestSignal, onTextStarted, messages, language,
              contextSummary: [contextSummary, ...memoryContext.filter(Boolean)].join('\n'),
              calendarEvents, dayTasks, medications, habits, resolvedHabits, creativePlacements,
              currentSettingsSnapshot, dayState: p.dayState,
            });
          } else {
            const coords = activeMode === 'maps' ? await resolveFreshGpsCoords() : userCoords;
            requestSignal.throwIfAborted();
            await sendGroundedTurn({ ...cloudTurn, mode: activeMode, signal: requestSignal, coords, contextSummary });
          }
          return null;
        },
      });
      signal.throwIfAborted();
      const unavailable = 'unavailable' in result;
      const reply = unavailable ? { text: unavailableText(result.unavailable, {
        mode: engine, lane: activeMode, online, localGate: LOCAL_GATES.tier2,
      }) } : result.value;
      const provider = unavailable ? undefined : result.provider;
      if (reply) updateMessages((prev) => [...prev, ...replyMessages(reply, streamId, provider)]);
    } catch (err: unknown) {
      if (!isAiAccount(account)) return;
      if (err instanceof DOMException && err.name === 'AbortError' && !hangTimedOut) return;
      const { errMsg, isTransientRate } = formatGeminiChatError(err, hangTimedOut);
      setGeminiStatus((prev) => ({
        ...prev,
        ok: false,
        connected: isTransientRate ? prev.connected : false,
        status: isTransientRate ? 'degraded' : 'offline',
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
