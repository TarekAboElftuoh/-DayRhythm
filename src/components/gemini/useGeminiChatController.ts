import { useEffect, useMemo, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type {
  AppLanguage,
  CreativeActivityPlacement, DynamicHabit, GeoLocation, GoogleCalendarEventItem, DayTask,
  LifeProfile, MedicationItem, MemoryItem, PersistedChatMessage, ResolvedHabitPlacement, SettingsSnapshotContext,
} from '../../types/dayrhythm';
import type { AssistantMode } from './types';
import { getAiAccount, isAiAccount } from '../../ai/memory/accountScope';
import { getProviderMode } from '../../ai/providerMode';
import { routeProviderTurn } from '../../ai/providerRouter';
import { getLocalBrain } from '../../ai/local/localBrain';
import { refreshLocalPacks } from '../../ai/local/localPacks';
import { getRollingContext } from '../../ai/memory/rollingContext';
import { getStyleTone, getStyleExamples } from '../../ai/memory/styleStore';
import { DEFAULT_TZ } from '../../engines/prayerEngine';
import { runAssistantTierZero } from './runAssistantTierZero';
import type { LocalReply } from '../../ai/router/localReply';
import { sendChatTurn } from './sendChatTurn';
import { sendGroundedTurn } from './sendGroundedTurn';
import type { useGeminiConnection } from './useGeminiConnection';
import { formatGeminiChatError } from './geminiChatErrorHelper';
import { useChatGps } from './useChatGps';

export { useChatGps, type UseChatGpsParams } from './useChatGps';

export interface UseGeminiChatControllerParams {
  mode: AssistantMode;
  draftsByMode: Record<AssistantMode, string>;
  loadingByMode: Record<AssistantMode, boolean>;
  setInputForMode: (m: AssistantMode, v: string) => void;
  setLoadingByMode: Dispatch<SetStateAction<Record<AssistantMode, boolean>>>;
  setStreamingMsgIdByMode: Dispatch<SetStateAction<Record<AssistantMode, string | null>>>;
  setStreamStatusByMode: Dispatch<SetStateAction<Record<AssistantMode, string>>>;
  abortControllersRef: MutableRefObject<Record<AssistantMode, AbortController | null>>;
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
  onLogTierZeroWater?: () => boolean;
  dayState?: import('../../ai/localReadState').GeminiDayState;
  setGeminiStatus: ReturnType<typeof useGeminiConnection>['setGeminiStatus'];
}

export function useGeminiChatController(p: UseGeminiChatControllerParams) {
  const {
    mode, draftsByMode, loadingByMode, setInputForMode, setLoadingByMode,
    setStreamingMsgIdByMode, setStreamStatusByMode, abortControllersRef, userScrolledUpRef,
    onGoogleSignIn, onChangeMessages, activeLocation, userCoords, setUserCoords, setGpsStatus,
    memories, messages, lifeProfile, language, contextSummary, calendarEvents, dayTasks,
    medications, habits, resolvedHabits, creativePlacements, currentSettingsSnapshot, setGeminiStatus,
  } = p;

  const stopGeneration = (targetMode: AssistantMode = mode) => {
    abortControllersRef.current[targetMode]?.abort();
    abortControllersRef.current[targetMode] = null;
    setLoadingByMode((prev) => ({ ...prev, [targetMode]: false }));
    setStreamingMsgIdByMode((prev) => ({ ...prev, [targetMode]: null }));
    setStreamStatusByMode((prev) => ({ ...prev, [targetMode]: '' }));
  };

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
    overrideMode?: AssistantMode,
    options?: { bypassCache?: boolean; queuedId?: string }
  ) => {
    const activeMode = overrideMode ?? mode;
    const query = (overrideText ?? draftsByMode[activeMode]).trim();
    if (!query || loadingByMode[activeMode] || abortControllersRef.current[activeMode]) return;
    const account = getAiAccount();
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
    if (!overrideText) setInputForMode(activeMode, '');
    setLoadingByMode((prev) => ({ ...prev, [activeMode]: true }));
    setStreamStatusByMode((prev) => ({
      ...prev,
      [activeMode]:
        activeMode === 'maps'
          ? 'جارٍ البحث في الخرائط حول موقعك'
          : activeMode === 'search'
            ? 'جارٍ البحث المباشر وتجميع المصادر'
            : 'جارٍ إعداد الرد وفق إعداداتك وذاكرتك',
    }));

    const controller = new AbortController();
    abortControllersRef.current[activeMode] = controller;
    let hangTimedOut = false;
    const hangTimeoutId = window.setTimeout(() => {
      hangTimedOut = true;
      controller.abort();
    }, 45_000);
    const startedAt = Date.now();
    const normalizedQueryKey = query.replace(/\s+/g, ' ').toLowerCase();

    const signal = AbortSignal.any([controller.signal, account.signal]);
    const streamId = userMsg.id.replace(/^u-/, 'm-');
    const shared = {
      query, normalizedQueryKey, bypassCache, streamId, startedAt,
      activeLocation, lifeProfile, serializedMemories, memoriesCount: memories.length,
      onChangeMessages: updateMessages,
      setStreamStatus: (status: string) => {
        if (!signal.aborted) setStreamStatusByMode((prev) => ({ ...prev, [activeMode]: status }));
      },
      setStreamingMsgId: (id: string | null) => {
        if (!signal.aborted) setStreamingMsgIdByMode((prev) => ({ ...prev, [activeMode]: id }));
      },
      setGeminiStatus: (next: Parameters<typeof setGeminiStatus>[0]) => { if (!signal.aborted) setGeminiStatus(next); },
    };
    try {
      const timeZone = p.dayState?.timeZone ?? activeLocation.timeZone ?? lifeProfile.currentTimeZone ?? DEFAULT_TZ;
      const online = navigator.onLine !== false;
      const local = getLocalBrain({
        text: query, timeZone, day: p.dayState, settingsSnapshot: currentSettingsSnapshot,
        events: calendarEvents.filter((e) => Date.parse(e.end || e.start) >= startedAt),
        tasks: dayTasks, medications, habits, creative: creativePlacements.map(({ activity }) => activity),
        mayWait: !online || getProviderMode(account) === 'local',
      });
      const result = await routeProviderTurn<LocalReply | null, typeof shared>({
        mode: getProviderMode(account, Boolean(local)), lane: activeMode, online,
        context: shared, signal, local, allowLocalAnswer: Boolean(local?.answer),
        tierZero: () => runAssistantTierZero(query, streamId, timeZone, p.dayState, p.onLogTierZeroWater),
        cloud: async (request, requestSignal, onTextStarted) => {
          if (activeMode === 'chat') {
            const memoryContext = [getRollingContext()?.summary, getStyleTone(),
              ...getStyleExamples().slice(0, 3).map(({ in: text, tool, args }) => JSON.stringify({ text, tool, args }).slice(0, 420))];
            await sendChatTurn({
              ...request, signal: requestSignal, onTextStarted, messages, language,
              contextSummary: [contextSummary, ...memoryContext.filter(Boolean)].join('\n'),
              calendarEvents, dayTasks, medications, habits, resolvedHabits, creativePlacements,
              currentSettingsSnapshot, dayState: p.dayState,
            });
          } else {
            const coords = activeMode === 'maps' ? await resolveFreshGpsCoords() : userCoords;
            requestSignal.throwIfAborted();
            await sendGroundedTurn({ ...request, mode: activeMode, signal: requestSignal, coords, contextSummary });
          }
          return null;
        },
      });
      signal.throwIfAborted();
      const unavailable = 'unavailable' in result;
      const reply = unavailable ? { text: result.unavailable === 'pack' ? 'الأوامر السريعة متاحة. نزّل حزمة محلية للردود التانية.'
        : result.unavailable === 'switch-local' ? 'جرّب الوضع المحلي عشان تكمل من غير اتصال.'
          : 'محتاج إنترنت للسؤال ده.' } : result.value;
      if (reply) updateMessages((prev) => [...prev, {
        ...reply, id: streamId, role: 'model', mode: activeMode, createdAtIso: new Date().toISOString(),
        provider: unavailable ? undefined : result.provider,
      }]);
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
      if (abortControllersRef.current[activeMode] === controller) {
        abortControllersRef.current[activeMode] = null;
        setLoadingByMode((prev) => ({ ...prev, [activeMode]: false }));
        setStreamingMsgIdByMode((prev) => ({ ...prev, [activeMode]: null }));
        setStreamStatusByMode((prev) => ({ ...prev, [activeMode]: '' }));
      }
    }
  };

  return { stopGeneration, handleSignInClick, requestBrowserGps, sendMessage };
}
