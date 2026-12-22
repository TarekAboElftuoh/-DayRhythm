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
import { toWireTask } from '../../ai/wireTask';
import {
  apiFetchJson,
  apiFetchStream,
  apiStreamGeminiOverWs,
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
  const wireTasks = dayTasks.slice(0, 30).map(toWireTask);
  const clientCacheKey = buildClientGeminiCacheKey([
    'chat_v3_cloud',
    todayLocalIso,
    timeBucket10m,
    normalizedQueryKey,
    contextDependent ? chatHistory.slice(-4) : '',
    contextSummary.slice(0, 800),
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
  let streamedSuccessfully = false;

  const finalize = (payload: {
    text?: string;
    sources?: Array<{ title: string; uri: string }>;
    pendingProposal?: PersistedChatMessage['pendingProposal'];
    latencyMs?: number;
    memoriesAppliedCount?: number;
    model?: string;
    cached?: boolean;
    usedReadTools?: boolean;
  }) => {
    signal.throwIfAborted(); args.onTextStarted?.();
    const latencyMs = payload.latencyMs ?? Math.max(1, Date.now() - startedAt);
    setGeminiStatus({
      ok: true, connected: true, status: 'online',
      model: payload.model || 'gemini-3.1-flash-lite', latencyMs, checkedAtIso: new Date().toISOString(),
    });
    const preparedProposal = payload.pendingProposal ? { ...payload.pendingProposal, status: 'pending' as const } : undefined;
    const finalText = payload.text || 'تم إعداد التعديل.';
    const finalSources = Array.isArray(payload.sources) && payload.sources.length > 0 ? payload.sources : undefined;
    if (!preparedProposal && !payload.usedReadTools && finalText.trim()) {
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
      cached: Boolean(payload.cached), retryPrompt: payload.cached ? query : undefined,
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
      signal.throwIfAborted(); args.onTextStarted?.();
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

  try {
    streamedSuccessfully = await apiStreamGeminiOverWs(requestBody, chatStreamHandlers);
  } catch (wsErr: unknown) {
    if ((wsErr instanceof DOMException && wsErr.name === 'AbortError') || streamInserted) throw wsErr;
  }

  if (!streamedSuccessfully) {
    try {
      streamedSuccessfully = await apiFetchStream('/api/chat/stream', requestBody, chatStreamHandlers);
    } catch (streamErr: unknown) {
      if ((streamErr instanceof DOMException && streamErr.name === 'AbortError') || streamInserted) throw streamErr;
    }
  }

  if (!streamedSuccessfully) {
    const { ok, data, status } = await apiFetchJson<{
      text?: string; error?: string; sources?: Array<{ title: string; uri: string }>;
      pendingProposal?: PersistedChatMessage['pendingProposal']; latencyMs?: number;
      memoriesAppliedCount?: number; model?: string; cached?: boolean; usedReadTools?: boolean;
    }>('/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(requestBody), signal,
    });
    if (!ok) throw Object.assign(new Error(data.error || 'تعذر الرد من المساعد.'), { status });
    finalize(data);
  }
}
