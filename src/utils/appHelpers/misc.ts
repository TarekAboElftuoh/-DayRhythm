import { getAndroidBridge } from '../../services/nativeBridgeTypes';
import {
  CalendarActionProposal,
  CalendarTombstone,
  CreativeActivityItem,
  DynamicHabit,
  GoogleCalendarEventItem,
  HydrationDayLog,
  MemoryItem,
  PeriodicRitualStatus,
  PersistedChatMessage,
  ScheduleBlock,
  SharedChangelogEntry,
  SilentNotificationItem,
} from '../../types/dayrhythm';
import type { CapsulePrefs } from '../../components/FloatingPiPCapsule';
import { DEFAULT_CREATIVE_ACTIVITIES, DEFAULT_HABITS, DEFAULT_MEMORIES, type SyncedRhythmPayload } from '../../firebase/typesAndDefaults';
import { sanitizeCreativeActivityItem, sanitizeDynamicHabit } from '../../firebase/habitSanitizers';
import { sanitizeMemoryItem } from '../../firebase/memoriesRepo';
import { MEDS_STORAGE_KEY } from '../../hooks/useMedications';
import {
  getDateIsoInTimeZone,
  getNowMinutesInTimeZone,
  getTimeZoneOffsetString,
} from '../../engines/prayerEngine';
import { clearGeminiClientCache } from '../../services/api/cache';
import { sanitizePersistedChats } from '../../services/api/chatMessages';


// Fields that only make sense together are written together (a cup count without its date key
// could land on the wrong day).
export const RHYTHM_FIELD_GROUPS: ReadonlyArray<ReadonlyArray<keyof SyncedRhythmPayload>> = [
  [
    'hydrationDateKey',
    'cupsLogged',
    'targetCups',
    'hydrationWeeklyCounts',
    'hydrationSlotOpIds',
    'hydrationRemovedOpIds',
    'hydrationUpdatedAtMs',
  ],
  ['dailyCommitmentDays', 'dailyCommitmentDoneToday', 'waterTargetDays', 'waterTargetDoneToday'],
  ['quietMode'],
  ['adhanOverrideSilent'],
  ['surfaceTheme'],
  ['deviceSettings'],
  ['lifeProfile'],
  ['uiPrefs'],
  ['appSettings'],
  ['medications'],
  ['creativeActivities'],
  ['habits'],
  ['memories'],
  ['completedOverrides'],
  ['completedOverrideDates'],
  ['specialFastDecisions'],
  ['sunlightSettings', 'sunlightSettingsUpdatedAt'],
  ['fastingOverride', 'fastingOverrideDateKey'],
  ['isFridayMode'],
  ['includeBiweeklyPcCleanup'],
  ['periodicRituals'],
  ['travelState'],
  ['pomodoro'],
];

export function serializeRhythmFields(p: SyncedRhythmPayload): Record<string, string> {
  const out: Record<string, string> = {};
  for (const group of RHYTHM_FIELD_GROUPS) {
    for (const key of group) out[key] = JSON.stringify(p[key] ?? null);
  }
  return out;
}

export function detectIsMobileDeviceClient(): boolean {
  if (typeof window === 'undefined') return false;
  // The Android APK always exposes this native bridge.
  if (getAndroidBridge()) return true;
  const ua = navigator.userAgent || '';
  // NOTE: never decide by window width. A narrow PC window used to be treated as the phone,
  // which published the PC's battery as "phone battery" (false "unplug the charger" alerts)
  // and let the PC overwrite the phone's GPS location.
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export const INITIAL_TOMBSTONES: CalendarTombstone[] = [];

export const INITIAL_PERIODIC_RITUALS: PeriodicRitualStatus[] = [
  {
    id: 'room_weekly',
    emojiPair: '🧹 🛏️',
    titleAr: 'تنظيف الغرفة الأسبوعي',
    titleEn: 'Weekly Room Cleanup',
    intervalDays: 7,
    timeLabelAr: 'أسبوعياً',
    daysSinceLast: 0,
    lastCompletedIso: '',
  },
  {
    id: 'pc_biweekly',
    emojiPair: '💻 🧼',
    titleAr: 'ترتيب وتنظيف المكتب/الجهاز',
    titleEn: 'Biweekly Workspace Cleanup',
    intervalDays: 14,
    timeLabelAr: 'كل أسبوعين',
    daysSinceLast: 0,
    lastCompletedIso: '',
  },
  {
    id: 'personal_monthly',
    emojiPair: '✂️ 🚿',
    titleAr: 'العناية الدورية (كل 30 يوماً)',
    titleEn: 'Monthly Care Cycle (30d)',
    intervalDays: 30,
    timeLabelAr: 'كل 30 يوماً',
    daysSinceLast: 0,
    lastCompletedIso: '',
  },
];

export const INITIAL_CHANGELOG: SharedChangelogEntry[] = [];

export function extractEmojiPair(summary: string, fallback = '📅'): string {
  const tokens = summary.trim().split(/\s+/).filter(Boolean);
  const emojiRe = /\p{Extended_Pictographic}/u;
  const leading: string[] = [];
  for (const tok of tokens) {
    // Token is purely emoji / variation selectors / ZWJ
    const stripped = tok.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '');
    if (emojiRe.test(tok) && stripped.length === 0) {
      leading.push(tok);
      if (leading.length === 3) break;
    } else {
      break;
    }
  }
  if (leading.length > 0) {
    return leading.join(' ');
  }
  if (tokens.length > 0 && emojiRe.test(tokens[0])) {
    return tokens[0];
  }
  return fallback;
}


