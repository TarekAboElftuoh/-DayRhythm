import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';

/** `dayrhythm:update-status`: Android and Windows send `status`; `state` is the older name. */
export function isUpdateBusy(detail: { status?: string; state?: string }): boolean {
  const status = detail.status ?? detail.state;
  return status === 'checking' || status === 'downloading';
}

export function getActiveNativeTheme(): 'sun' | 'amoled' {
  return typeof document !== 'undefined' && document.documentElement?.classList?.contains('theme-sun')
    ? 'sun'
    : 'amoled';
}

/** Windows `native-alert` payload for the charge card (see NativeAlertPayload.cs). */
export function buildChargeNativeAlert(item: PersistentAlertItem) {
  return {
    type: 'native-alert',
    id: item.id,
    // Never synthesize a key: Windows echoes it back and it must match the web card's own.
    occurrenceKey: item.occurrenceKey || '',
    soundFamily: 'charge',
    emoji: item.emoji,
    title: item.title,
    description: item.description || '',
    sourceLabel: 'تنبيه الشحن · دقيقة كل 5 دقائق حتى الفصل',
    time12h: item.time12h,
    category: 'charge',
    isHydration: false,
    isContinuous: true,
    durationSeconds: 60,
    snoozeMinutes: 5,
    theme: getActiveNativeTheme(),
  };
}
