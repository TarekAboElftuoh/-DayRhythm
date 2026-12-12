import { formatMinutes12h, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { parseNativeFocusAction } from '../engines/focus/focusNativeActions';
import { MED_EARLY_CONFIRM_EVENT, type MedConfirmEarlyPromptDetail } from '../services/nativeBridgeTypes';
import { publishWidgetDeepLink } from '../services/widgetDeepLinkBus';
import { isEarlyMedConfirmTap, isWaveTwoQuickAction } from './widgetActionValidation';

/**
 * Determines whether a queued native quick action should run the alarm-dismiss step.
 * `water_add`, `capture_task`, `focus_toggle`, `quiet_toggle`, focus controls,
 * and undo or early-blocked `med_confirm` actions MUST NEVER dismiss ringing alarms.
 */
export function shouldDismissAlarmForQuickAction(item: unknown): boolean {
  if (parseNativeFocusAction(item)) return false;
  if (isWaveTwoQuickAction(item)) {
    if (item.kind === 'water_add' || item.kind === 'capture_task' || item.kind === 'focus_toggle' || item.kind === 'quiet_toggle') {
      return false;
    }
    if (item.kind === 'med_confirm') {
      return !item.undo && !isEarlyMedConfirmTap(item);
    }
  }
  return true;
}

/** Routes an early widget/shortcut `med_confirm` tap to explicit in-app confirmation (`1B2`). */
export function routeEarlyDoseConfirmation(
  detail: MedConfirmEarlyPromptDetail,
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void,
  timeZone: string,
): boolean {
  publishWidgetDeepLink({ kind: 'next_dose' });
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(MED_EARLY_CONFIRM_EVENT, { detail }));
  }
  const safeClock = formatMinutes12h(
    getNowMinutesInTimeZone(timeZone, new Date(detail.earliestSafeDoseAtMs)),
    'ar',
  );
  showToast(`⚠️ الجرعة مبكرة عن الفاصل الآمن — أكّدها يدوياً من بطاقة العلاجات (أقرب وقت آمن: ${safeClock})`, 'warning');
  return true;
}
