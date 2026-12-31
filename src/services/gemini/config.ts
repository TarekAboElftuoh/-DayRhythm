import type {
  DynamicHabitAnchor, DynamicHabitStatus, FreeWindow, GroundingPlace,
  PersistedChatMessage, SeasonalSleepMode, SettingsSnapshotContext,
} from '../../types/dayrhythm';
import type { GeminiLocalReadState } from '../../ai/localReadState';
import type { GeminiRoute } from './modelRouter';
export * from './modelRouter';

/**
 * Build-time default key, empty in released builds. Never hard-code a key here (this repository is public)
 * and never pass one to a release build: Vite writes VITE_GEMINI_API_KEY into the public bundle, so the
 * workflow does not set it. Users paste their own key in the app's «مفتاح Gemini» settings (stored only on the device).
 */
export const DEFAULT_GEMINI_API_KEY: string = (
  (import.meta.env?.VITE_GEMINI_API_KEY as string | undefined) || ''
).trim();
export const GEMINI_API_KEY_STORAGE_KEY = 'dayrhythm_gemini_api_key_v1';

export function getGeminiApiKey(): string {
  if (typeof window === 'undefined') return DEFAULT_GEMINI_API_KEY;
  try {
    const saved = (localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || '').trim();
    if (saved) return saved;
  } catch {
    // ignore storage access errors
  }
  return DEFAULT_GEMINI_API_KEY;
}

export function setGeminiApiKey(rawKey: string): { saved: string; error?: string } {
  const cleaned = rawKey.trim();
  if (typeof window !== 'undefined') {
    try {
      if (cleaned) {
        localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, cleaned);
      } else {
        localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }
  return { saved: cleaned || DEFAULT_GEMINI_API_KEY };
}

export function resetGeminiApiKey(): string {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return DEFAULT_GEMINI_API_KEY;
}

export function isCustomGeminiApiKeySet(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = (localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY) || '').trim();
    return Boolean(saved && saved !== DEFAULT_GEMINI_API_KEY);
  } catch {
    return false;
  }
}

export interface GeminiConnectionStatus {
  ok: boolean;
  connected: boolean;
  status: 'checking' | 'online' | 'degraded' | 'offline';
  model: string;
  latencyMs: number;
  checkedAtIso?: string;
  error?: string;
}

export interface GeminiStreamDonePayload {
  text: string;
  places?: GroundingPlace[];
  sources?: Array<{ title: string; uri: string }>;
  pendingProposal?: PersistedChatMessage['pendingProposal'];
  latencyMs?: number;
  memoriesAppliedCount?: number;
  model?: string;
  cached?: boolean;
  usedReadTools?: boolean;
  /** The reply was replaced by a "nothing was proposed" warning: offer Retry, never cache. */
  noProposal?: boolean;
}

export interface ChatStreamHandlers {
  signal?: AbortSignal;
  onStatus?: (statusText: string) => void;
  /** Any bytes arrived, including silent thinking or tool-call chunks. */
  onActivity?: () => void;
  onDelta: (deltaText: string) => void;
  onDone: (payload: GeminiStreamDonePayload) => void;
}

export interface ChatPrompt {
  systemInstruction: string;
  memoriesAppliedCount: number;
  /** Per-turn data, sent as the first part of the same user message as the question. */
  turnContext?: string;
}

export interface ChatRequestPayload {
  message: string;
  /** Overrides routing by message text. */
  route?: GeminiRoute | 'search';
  localReadState?: GeminiLocalReadState;
  bypassCache?: boolean;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  contextSummary?: string;
  learnedContext?: string;
  longTermChatContext?: string;
  memories?: Array<{
    id: string;
    category: string;
    ruleText: string;
    source?: string;
  }>;
  calendarEvents?: Array<{
    id: string;
    calendarId?: string;
    calendarTitle?: string;
    summary: string;
    description?: string;
    location?: string;
    start: string;
    end?: string;
  }>;
  tasks?: Array<{
    id: string;
    taskListId: string;
    taskListTitle?: string;
    title: string;
    status: string;
    due?: string;
  }>;
  medications?: Array<{
    id: string;
    name: string;
    time24?: string;
    times24?: string[];
    daysOfWeek?: number[];
    fastingPolicy?: string;
    doseNote?: string;
    takenToday?: boolean;
    takenDosesToday?: string[];
    courseEndDate?: string;
    remainingDoses?: number;
    totalDoses?: number;
    refillAlertDays?: number;
    takenDates?: string[];
  }>;
  settingsSnapshot?: SettingsSnapshotContext;
  freeWindows?: FreeWindow[];
  seasonalSleepMode?: SeasonalSleepMode;
  creativeActivities?: Array<{
    id: string;
    name: string;
    emoji?: string;
    cadence?: string;
    goalCount?: number;
    sessionsInPeriod?: number;
    weeklyGoalSessions: number;
    sessionsThisWeek: number;
    sessionMinutes: number;
    completedToday?: boolean;
    scheduledTime24?: string;
    expiresOnDate?: string;
  }>;
  habits?: Array<{
    id: string;
    title: string;
    status: DynamicHabitStatus;
    anchor: DynamicHabitAnchor;
    durationMin: number;
    daysOfWeek?: number[];
    skipOnFasting?: boolean;
    completedToday?: boolean;
    resolvedTimeLabel?: string;
    isFallbackSlot?: boolean;
    isFlexibleUnplaced?: boolean;
    skippedReasonAr?: string;
  }>;
}
