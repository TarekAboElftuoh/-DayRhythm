import type React from 'react';
import type {
  ActiveSanctuaryState,
  LifeProfile,
  SilentNotificationItem,
  TaskSoundCategory,
} from '../types/dayrhythm';
import { playTaskSignature, TASK_SOUND_META } from '../engines/audioEngine';
import { vibratePattern } from '../services/hapticBridge';
import { formatNow12hInTimeZone } from '../engines/prayerEngine';
import { cleanCalendarText } from '../services/api/blockDisplay';
import { dedupeAlertBody, labelRepeatsTitle } from '../components/alertNameDedupe';
import { classifyAlertRole, policySilences, silenceStateOf } from './silencePolicy';
import type { SanctuarySilenceMode } from '../services/cloudState/types';

export function handleSanctuaryAlert(params: {
  activeSanctuary: ActiveSanctuaryState;
  lifeProfile: LifeProfile;
  category: TaskSoundCategory;
  /** occurrenceKey or blockId; identifies wake-up and solar alerts. */
  alertKey?: string;
  /** Rings through sleep / meeting, but never past the silence policy. */
  bypassSanctuary?: boolean;
  visibleTitle: string;
  visibleDescription: string;
  visibleSource: string;
  isAndroidNative: boolean;
  activeTimeZone: string;
  setSilentNotifications: React.Dispatch<React.SetStateAction<SilentNotificationItem[]>>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}): boolean {
  const {
    activeSanctuary,
    lifeProfile,
    category,
    visibleTitle,
    visibleDescription,
    visibleSource,
    isAndroidNative,
    activeTimeZone,
    setSilentNotifications,
    showToast,
  } = params;
  if (activeSanctuary.type === 'none') return false;
  const role = classifyAlertRole(params.alertKey, category);
  const silenced = policySilences(role, silenceStateOf(activeSanctuary));
  // Wake / suhoor / bedtime are known by key, so they show without a bypass flag. 'prayer' can come from a task title: it needs one.
  // A dose in sleep hours (snoozed ones carry no bypass) shows as a muted card, never an inbox entry.
  const sleepDose = category === 'medication' && (activeSanctuary.type === 'sleep' || activeSanctuary.inSleep);
  if (!silenced && (params.bypassSanctuary || role === 'wake' || role === 'bedtime' || sleepDose)) return false;
  // Focus completion still rings during sleep hours: the user is awake and working.
  if (category === 'pomodoro' && activeSanctuary.type === 'sleep') return false;

  const meta = TASK_SOUND_META[category];
  const isPrayerOrSleep = activeSanctuary.type === 'prayer' || activeSanctuary.type === 'sleep';
  const silenceMode: SanctuarySilenceMode = isPrayerOrSleep
    ? lifeProfile.sanctuarySilenceMode ?? 'silent_inbox'
    : 'silent_inbox';
  if (silenceMode === 'hide_all') return true;

  const cleanedTitle = cleanCalendarText(visibleTitle);
  const hasReadableChars = cleanedTitle.replace(/[\p{Extended_Pictographic}\uFE0F\u200D\s]/gu, '').length > 0;
  const readableTitle = hasReadableChars ? cleanedTitle : meta.labelAr;
  // Drop the description when it just repeats the title (prevents "لا لا"-style duplicates).
  const shortDescription = dedupeAlertBody(visibleDescription || (labelRepeatsTitle(visibleSource, readableTitle) ? '' : visibleSource), readableTitle);

  if (!isPrayerOrSleep && !isAndroidNative) {
    playTaskSignature(category, { sanctuary: activeSanctuary, repeatCount: 1 });
  } else if (activeSanctuary.type === 'sleep' && silenceMode === 'vibrate_notif' && !isAndroidNative) {
    vibratePattern([160, 80, 160]);
  }

  const reasonAr =
    activeSanctuary.type === 'prayer' ? 'وقت الصلاة' : activeSanctuary.type === 'sleep' ? 'وقت النوم' : 'وضع الاجتماع';
  const item: SilentNotificationItem = {
    id: `sn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: readableTitle,
    description: shortDescription,
    reasonAr,
    time12h: formatNow12hInTimeZone(activeTimeZone, 'ar'),
    soundCategory: category,
    createdAtIso: new Date().toISOString(),
  };
  setSilentNotifications((prev) => [item, ...prev].slice(0, 25));

  if ((silenceMode === 'silent_notif' || silenceMode === 'vibrate_notif') && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(readableTitle, { body: shortDescription ? `${shortDescription} · ${reasonAr}` : reasonAr, silent: true });
    } catch { /* ignore */ }
  }
  showToast(
    `${silenceMode === 'vibrate_notif' && activeSanctuary.type !== 'prayer' ? '📳' : '🔕'} ${readableTitle}${shortDescription ? ` — ${shortDescription}` : ''}`
  );
  return true;
}
