import type { GeminiRoute, GeminiStreamDonePayload } from './config';
import { apiStreamGeminiChatClient } from './chatStream';
import {
  AppSettingsPatch,
  CalendarActionProposal,
  CreativeActivityActionProposal,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  FreeWindow,
  GroundingPlace,
  MedicationActionProposal,
  MemoryActionProposal,
  PersistedChatMessage,
  SeasonalSleepMode,
  SettingsSnapshotContext,
  TaskActionProposal,
} from '../../types/dayrhythm';
import { formatMinutes12h, calculateEgyptianPrayerTimes } from '../../engines/prayerEngine';
import {
  DYNAMIC_HABIT_ANCHOR_LABELS,
  computeDailyRhythmPlan,
  formatDurationAr,
} from '../../engines/lifeRhythmEngine';
import { formatSettingsSchemaForGemini } from '../../utils/settingsPatchValidator';
import { type GeminiFunctionCall, sanitizeGeminiOutputText, cleanDisplayMessageText } from '../geminiSanitizer/callParser';
import type { GeminiScheduleGuardContext, GeminiScheduleGuardResult, GeminiScheduleGuardViolation } from '../geminiSanitizer/guardTypes';
import { extractPendingProposalFromFunctionCalls } from '../geminiSanitizer/proposalExtractor';
import { validateGeminiScheduleProposal } from '../geminiSanitizer/validateScheduleProposal';

import { GEMINI_CHAT_NON_STREAM_TIMEOUT_MS, getGeminiApiKey, markModelUnavailable, rememberWorkingModel, resolveGeminiModelOrder, withModelConfig, type ChatRequestPayload, type ChatStreamHandlers } from './config';
import { buildChatSystemInstruction, normalizeGeminiHistory, shouldAttachChatTools } from './chatPromptBuilder';
import { formatFriendlyGeminiErrorAr } from './errorsAndStatus';

// fetchGeminiChatNonStream lives in chatShared.ts so chatStream.ts can use it without importing this file (breaks the cycle).
export { fetchGeminiChatNonStream } from './chatShared';

/**
 * Client-Side Maps Query: Queries free OSM Photon API directly for nearby geographic places,
 * then generates a clean Gemini Arabic summary with live Google Maps URLs!
 */

export async function apiStreamGeminiSearchClient(
  payload: {
    query: string;
    lat?: number;
    lng?: number;
    memories?: Array<{ ruleText: string; category?: string }>;
    constitutionBrief?: string;
  },
  handlers: ChatStreamHandlers
): Promise<boolean> {
  const startedAt = Date.now();
  const query = (payload.query || '').trim();

  handlers.onStatus?.('جارٍ البحث والتحليل العلمي الذكي...');

  const prompt = `أنت الباحث العلمي الذكي في تطبيق «إيقاع اليوم | DayRhythm».
استعلام البحث: "${query}"

أجب باللغة العربية بوضوح ودقة واختصار، مع مراعاة النصائح الصحية والعلمية ونظام التوقيت 12 ساعة (ص/م).`;

  return apiStreamGeminiChatClient(
    {
      message: prompt,
      contextSummary: payload.constitutionBrief,
      memories: payload.memories?.map((m, idx) => ({ id: `m-${idx}`, category: m.category || 'general', ruleText: m.ruleText })),
    },
    {
      signal: handlers.signal,
      onStatus: handlers.onStatus,
      onDelta: handlers.onDelta,
      onDone: (donePayload) => {
        handlers.onDone({
          ...donePayload,
          latencyMs: Math.max(1, Date.now() - startedAt),
        });
      },
    }
  );
}

