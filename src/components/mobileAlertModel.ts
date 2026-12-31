import type { PersistentAlertItem } from './PersistentAlertOverlay';
import type { TaskSoundCategory } from '../types/dayrhythm';
import { formatNow12hInTimeZone } from '../engines/prayerEngine';
import { isSoundFamily } from '../engines/audio/soundRegistry';
import { parseDayTaskAlarmId } from '../engines/rhythm/dayTaskTimeline';
import { dedupeAlertBody } from './alertNameDedupe';
import { cleanCalendarText } from '../services/api/blockDisplay';
import { extractEmojiPair } from '../utils/appHelpers/misc';
import { resolveFluentEmoji } from '../utils/fluentEmojiResolver';
import { resolveDefaultAlertSourceLabel } from '../app/alertAudioPolicy';

export type AlertPrimaryIconKind = 'water' | 'med' | 'done' | 'stop';

export interface AlertPrimaryActionMeta {
  canComplete: boolean;
  label: string;
  iconKind: AlertPrimaryIconKind;
}

/** Resolves Formal Arabic single primary action label & semantic icon without raw color overrides. */
export function resolveAlertPrimaryAction(
  alert: PersistentAlertItem | null,
  isAdhan: boolean
): AlertPrimaryActionMeta {
  if (!alert) return { canComplete: false, label: 'تم', iconKind: 'done' };
  const isWater = alert.category === 'water' || Boolean(alert.isHydration);
  if (isAdhan) return { canComplete: false, label: 'إيقاف التنبيه', iconKind: 'stop' };
  if (isWater) {
    return {
      canComplete: true,
      label: alert.isWakeElectrolyte ? 'شربت الماء' : 'شربت كوبًا من الماء',
      iconKind: 'water',
    };
  }
  if (alert.medicationId) {
    return { canComplete: true, label: 'تناولت الجرعة', iconKind: 'med' };
  }
  if (alert.taskId && alert.taskListId) {
    return { canComplete: true, label: 'أنجزت المهمة', iconKind: 'done' };
  }
  const completable = !alert.isTest && Boolean(
    alert.habitId || alert.blockId || alert.dayTaskId || parseDayTaskAlarmId(alert.occurrenceKey)
  );
  return completable
    ? { canComplete: true, label: 'تم', iconKind: 'done' }
    : { canComplete: false, label: 'إيقاف التنبيه', iconKind: 'stop' };
}

export interface NativeFiredAlertDetail {
  alarmId?: string;
  kind?: string;
  title?: string;
  body?: string;
  medicationId?: string;
  doseTime24?: string;
  snoozeMinutes?: number;
  occurrenceKey?: string;
  sourceLabel?: string;
  soundFamily?: string;
  habitId?: string;
  dayTaskId?: string;
  taskId?: string;
  taskListId?: string;
  blockId?: string;
  /** A snoozed or unanswered alert ringing again under its own key. */
  repeat?: boolean;
}

const VALID_CATEGORIES = new Set<string>([
  'prayer', 'water', 'medication', 'meeting_event', 'deep_work',
  'walk_health', 'sunlight', 'charge', 'general',
]);

function normalizeCategory(raw?: string): TaskSoundCategory {
  if (raw === 'habit') return 'walk_health';
  if (raw === 'event' || raw === 'calendar') return 'meeting_event';
  if (raw === 'task') return 'general';
  if (raw && VALID_CATEGORIES.has(raw)) return raw as TaskSoundCategory;
  return 'general';
}

/** Converts an Android foreground unlocked-screen alarm event into an in-app PersistentAlertItem. */
export function buildUnlockedNativeAlertItem(
  detail: NativeFiredAlertDetail,
  activeTimeZone: string
): PersistentAlertItem {
  const category = normalizeCategory(detail.kind);
  const rawTitle = (detail.title || '').trim();
  const leadEmoji = rawTitle ? extractEmojiPair(rawTitle, '') : '';
  const cleanTitle = (leadEmoji && rawTitle.startsWith(leadEmoji) ? rawTitle.slice(leadEmoji.length).trim() : rawTitle)
    || 'تنبيه إيقاع اليوم';
  const { canonical } = resolveFluentEmoji(leadEmoji || (category === 'water' ? '💧' : category === 'medication' ? '💊' : '🔔'));
  const occurrenceKey = (detail.occurrenceKey || '').trim() || undefined;
  const alarmId = (detail.alarmId || '').trim();
  const id = occurrenceKey || alarmId || `native_${Date.now().toString(36)}`;
  const description = dedupeAlertBody(cleanCalendarText((detail.body || '').trim()).slice(0, 220), cleanTitle) || undefined;

  return {
    id,
    occurrenceKey,
    emoji: canonical || leadEmoji || '🔔',
    title: cleanTitle,
    description,
    sourceLabel: (detail.sourceLabel || '').trim() || resolveDefaultAlertSourceLabel(category),
    time12h: formatNow12hInTimeZone(activeTimeZone, 'ar'),
    category,
    createdAtMs: Date.now(),
    durationMs: 60_000,
    isHydration: category === 'water',
    medicationId: detail.medicationId || undefined,
    medicationDoseTime24: detail.doseTime24 || undefined,
    habitId: detail.habitId || undefined,
    dayTaskId: detail.dayTaskId || parseDayTaskAlarmId(occurrenceKey || alarmId) || undefined,
    taskId: detail.taskId || undefined,
    taskListId: detail.taskListId || undefined,
    blockId: detail.blockId || undefined,
    soundFamily: isSoundFamily(detail.soundFamily) ? detail.soundFamily : undefined,
  };
}
