import { realCourseEnd } from '../../engines/rhythm/medDayContext';
import type React from 'react';
import type {
  AppLanguage,
  CreativeActivityPlacement,
  DynamicHabit,
  GeoLocation,
  GoogleCalendarEventItem,
  DayTask,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PersistedChatMessage,
  ResolvedHabitPlacement,
  SettingsSnapshotContext,
} from '../../types/dayrhythm';
import { DEFAULT_TZ, formatMinutes12h, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { selectWireTasks } from '../../ai/wireTask';
import {
  apiFetchStream,
  buildClientGeminiCacheKey,
  getCachedGeminiResponse,
  isContextDependentChatQuery,
  setCachedGeminiResponse,
  type GeminiConnectionStatus,
} from '../../services/apiClient';
import { buildLongTermChatContext, buildNormalizedHistory } from './chatHelpers';

export interface SendChatTurnArgs {
  query: string;
  normalizedQueryKey: string;
  bypassCache: boolean;
  streamId: string;
  startedAt: number;
  signal: AbortSignal;
  messages: PersistedChatMessage[];
  activeLocation: GeoLocation;
  lifeProfile: LifeProfile;
  language: AppLanguage;
  contextSummary: string;
  learnedContext?: string;
  serializedMemories: Array<{ id: string; category: MemoryItem['category']; ruleText: string; source: MemoryItem['source'] }>;
  memoriesCount: number;
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks: DayTask[];
  medications: MedicationItem[];
  habits: DynamicHabit[];
  resolvedHabits: ResolvedHabitPlacement[];
  creativePlacements: CreativeActivityPlacement[];
  currentSettingsSnapshot?: SettingsSnapshotContext;
  dayState?: import('../../ai/localReadState').GeminiDayState;
  onChangeMessages: React.Dispatch<React.SetStateAction<PersistedChatMessage[]>>;
  setStreamStatus: (s: string) => void;
  onTextStarted?: () => void;
  setStreamingMsgId: (id: string | null) => void;
  setGeminiStatus: React.Dispatch<React.SetStateAction<GeminiConnectionStatus>>;
}

export async function sendChatTurn(args: SendChatTurnArgs): Promise<void> {
  const {
    query, normalizedQueryKey, bypassCache, streamId, startedAt, signal,
    messages, activeLocation, lifeProfile, language, contextSummary,
    serializedMemories, memoriesCount, calendarEvents, dayTasks, medications,
    habits, resolvedHabits, creativePlacements, currentSettingsSnapshot,
    onChangeMessages, setStreamStatus, setStreamingMsgId, setGeminiStatus,
  } = args;
  const chatHistory = buildNormalizedHistory(messages);
  const timeBucket10m = Math.floor(Date.now() / (10 * 60_000));
  const contextDependent = isContextDependentChatQuery(query);
  const activeTz = activeLocation.timeZone || lifeProfile.currentTimeZone || DEFAULT_TZ;
  const todayLocalIso = getDateIsoInTimeZone(activeTz);
  const localReadState = { day: args.dayState, calendarEvents, dayTasks, medications, habits, resolvedHabits };
  const wireTasks = selectWireTasks(dayTasks);
  const clientCacheKey = buildClientGeminiCacheKey([
    'chat_v3_cloud',
    todayLocalIso,
    timeBucket10m,
    normalizedQueryKey,
    contextDependent ? chatHistory.slice(-4) : '',
    contextSummary,
    args.learnedContext,
    serializedMemories.map((m) => `${m.id}:${m.category}:${m.ruleText}`),
    calendarEvents.slice(0, 30).map((e) => `${e.id}:${e.start}:${e.summary}`),
    wireTasks,
    medications.map((m) => `${m.id}:${m.takenDateKey}:${m.remainingDoses ?? -1}`),
    habits.map((h) => `${h.id}:${h.status}:${h.anchor}:${h.completedDates.includes(todayLocalIso)}`),
    args.dayState?.weather?.fetchedAtIso, args.dayState?.sync, args.dayState?.hydrationHistory.at(-1),
  ]);
  if (!bypassCache) {
    const hit = getCachedGeminiResponse(clientCacheKey);
    if (hit) {
      args.onTextStarted?.();
      onChangeMessages((prev) => [
        ...prev,
        {
          id: streamId, role: 'model', mode: 'chat', provider: 'cloud', text: hit.text,
          createdAtIso: new Date().toISOString(), sources: hit.sources, latencyMs: 1,
          memoriesAppliedCount: hit.memoriesAppliedCount ?? memoriesCount, cached: true, retryPrompt: query,
        },
      ]);
      return;
    }
  }
  const requestBody = {
    message: query,
    localReadState,
    bypassCache,
    history: chatHistory,
    contextSummary,
    learnedContext: args.learnedContext,
    longTermChatContext: buildLongTermChatContext(messages, query),
    memories: serializedMemories,
    calendarEvents: calendarEvents
      .filter((e) => {
        const endMs = new Date(e.end || e.start).getTime();
        return Number.isNaN(endMs) || endMs >= Date.now();
      })
      .slice(0, 35)
      .map((e) => ({
        id: e.id, calendarId: e.calendarId, calendarTitle: e.calendarTitle,
        summary: e.summary, description: e.description, location: e.location, start: e.start, end: e.end,
      })),
    tasks: wireTasks,
    medications: medications.map((m) => ({
      id: m.id, name: m.name, time24: m.time24, times24: m.times24, daysOfWeek: m.daysOfWeek,
      fastingPolicy: m.fastingPolicy, doseNote: m.doseNote, takenToday: m.takenDateKey === todayLocalIso,
      takenDosesToday: m.takenDateKey === todayLocalIso ? m.takenDosesToday ?? [] : [],
      courseEndDate: realCourseEnd(m), remainingDoses: m.remainingDoses, totalDoses: m.totalDoses,
      refillAlertDays: m.refillAlertDays ?? 3, takenDates: m.takenDates ?? [],
    })),
    settingsSnapshot: currentSettingsSnapshot ?? {
      lifeProfile,
      medications: medications.map((m) => ({ id: m.id, name: m.name, fastingPolicy: m.fastingPolicy })),
    },
    creativeActivities: creativePlacements.map((p) => ({
      id: p.activity.id, name: p.activity.name, emoji: p.activity.emoji, cadence: p.cadence,
      goalCount: p.goalInPeriod, sessionsInPeriod: p.sessionsInPeriod,
      weeklyGoalSessions: p.activity.weeklyGoalSessions, sessionsThisWeek: p.sessionsThisWeek,
      sessionMinutes: p.activity.sessionMinutes, completedToday: p.doneToday,
      scheduledTime24: p.activity.scheduledTime24 || p.suggestedSlot?.time24, expiresOnDate: p.activity.expiresOnDate,
    })),
    habits: [
      ...resolvedHabits.map((r) => ({
        id: r.habit.id, title: r.habit.title, status: r.habit.status, anchor: r.habit.anchor,
        durationMin: r.habit.durationMin, daysOfWeek: r.habit.daysOfWeek, skipOnFasting: r.habit.skipOnFasting,
        completedToday: r.completedToday,
        resolvedTimeLabel: r.slot ? `${formatMinutes12h(r.slot.startMin, language)} – ${formatMinutes12h(r.slot.endMin, language)}` : undefined,
        isFallbackSlot: r.isFallbackSlot, isFlexibleUnplaced: r.isFlexibleUnplaced, skippedReasonAr: r.skippedReasonAr,
      })),
      ...habits.filter((h) => h.status === 'planned').map((h) => ({
        id: h.id, title: h.title, status: h.status, anchor: h.anchor,
        durationMin: h.durationMin, daysOfWeek: h.daysOfWeek, skipOnFasting: h.skipOnFasting, completedToday: false,
      })),
    ],
  };
  let streamInserted = false;
  const finalize = (payload: {
    text?: string;
    sources?: Array<{ title: string; uri: string }>;
    pendingProposal?: PersistedChatMessage['pendingProposal'];
    latencyMs?: number;
    memoriesAppliedCount?: number;
    model?: string;
    cached?: boolean;
    usedReadTools?: boolean;
    noProposal?: boolean;
  }) => {
    signal.throwIfAborted();
    args.onTextStarted?.();
    const latencyMs = payload.latencyMs ?? Math.max(1, Date.now() - startedAt);
    setGeminiStatus({
      ok: true, connected: true, status: 'online',
      model: payload.model || 'gemini-3.5-flash-lite', latencyMs, checkedAtIso: new Date().toISOString(),
    });
    const preparedProposal = payload.pendingProposal ? { ...payload.pendingProposal, status: 'pending' as const } : undefined;
    const finalText = payload.text || 'تم إعداد التعديل.';
    const finalSources = Array.isArray(payload.sources) && payload.sources.length > 0 ? payload.sources : undefined;
    if (!preparedProposal && !payload.usedReadTools && !payload.noProposal && finalText.trim()) {
      setCachedGeminiResponse(
        clientCacheKey,
        { text: finalText, sources: finalSources, memoriesAppliedCount: payload.memoriesAppliedCount ?? memoriesCount, model: payload.model },
        15 * 60_000
      );
    }
    const finalMsg: PersistedChatMessage = {
      id: streamId, role: 'model', mode: 'chat', provider: 'cloud', text: finalText, createdAtIso: new Date().toISOString(),
      sources: finalSources, pendingProposal: preparedProposal, latencyMs,
      memoriesAppliedCount: payload.memoriesAppliedCount ?? memoriesCount,
      cached: Boolean(payload.cached), error: payload.noProposal || undefined,
      retryPrompt: payload.cached || payload.noProposal ? query : undefined,
    };
    if (!streamInserted) {
      streamInserted = true;
      onChangeMessages((prev) => [...prev, finalMsg]);
    } else {
      onChangeMessages((prev) => prev.map((m) => (m.id === streamId ? finalMsg : m)));
    }
  };
  const chatStreamHandlers = {
    signal,
    onStatus: setStreamStatus,
    onDelta: (deltaText: string) => {
      signal.throwIfAborted();
      args.onTextStarted?.();
      if (!streamInserted) {
        streamInserted = true;
        setStreamingMsgId(streamId);
        onChangeMessages((prev) => [...prev, { id: streamId, role: 'model', mode: 'chat', provider: 'cloud', text: deltaText, createdAtIso: new Date().toISOString() }]);
      } else {
        onChangeMessages((prev) => prev.map((m) => (m.id === streamId ? { ...m, text: m.text + deltaText } : m)));
      }
    },
    onDone: finalize,
  };
  await apiFetchStream('/api/chat/stream', requestBody, chatStreamHandlers);
}
