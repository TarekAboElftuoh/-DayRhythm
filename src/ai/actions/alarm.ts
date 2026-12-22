import type { AlarmActionProposal } from '../../types/rhythm/aiActions';
import type { PersistentAlertItem } from '../../components/PersistentAlertOverlay';
import { actionTool, isRecord, parseAll } from './common';

export const ALARM_TOOL = actionTool('propose_alarm_actions', 'التعامل مع التنبيه الظاهر الآن: تم، إغلاق، تأجيل، أو إغلاق الكل. إغلاق تنبيه دواء يسجله متخطى.', 'alarmActions', {
  operation: { type: 'STRING', enum: ['complete_active', 'dismiss_active', 'snooze_active', 'dismiss_all'] },
  occurrenceKey: { type: 'STRING', description: 'مفتاح التنبيه النشط كما هو من get_live_status.' },
  minutes: { type: 'INTEGER', description: 'مع snooze_active: 5 أو 10 أو 15.' },
});

export function sanitizeAlarmAction(raw: unknown): AlarmActionProposal | null {
  if (!isRecord(raw)) return null;
  const { operation, occurrenceKey, minutes } = raw;
  if (operation === 'dismiss_all') return { operation };
  if (typeof occurrenceKey !== 'string' || !occurrenceKey) return null;
  if (operation === 'complete_active' || operation === 'dismiss_active') return { operation, occurrenceKey };
  if (operation === 'snooze_active' && (minutes === 5 || minutes === 10 || minutes === 15)) return { operation, occurrenceKey, minutes };
  return null;
}

export const alertKeyOf = (alert: Pick<PersistentAlertItem, 'id' | 'occurrenceKey'>): string =>
  alert.occurrenceKey || alert.id;

export interface AlarmDeps {
  current: () => PersistentAlertItem | null;
  queued: () => PersistentAlertItem[];
  acknowledge: (options: { occurrenceKey?: string; completeLocal?: () => void }) => void;
  snooze: (alert: PersistentAlertItem, minutes: number) => void;
  complete: (alert: PersistentAlertItem) => void;
  stopChargeAlert: () => void;
  removeQueued: (id: string) => void;
  /** Same signal as the card's Stop button: the dose is recorded as skipped. */
  dismissMedication: (alert: PersistentAlertItem) => void;
  /** Set when logging now would be an early dose; also opens the in-app confirmation. */
  blockEarlyDose: (alert: PersistentAlertItem) => boolean;
}

function dismiss(alert: PersistentAlertItem, deps: AlarmDeps): void {
  if (alert.id.startsWith('charge_')) deps.stopChargeAlert();
  else if (alert.medicationId && !alert.isTest) deps.dismissMedication(alert);
  else deps.acknowledge({ occurrenceKey: alert.occurrenceKey });
}

export function executeAlarmActions(items: readonly unknown[], deps: AlarmDeps): void {
  const actions = parseAll(items, sanitizeAlarmAction, 'إجراء تنبيه غير صالح');
  if (actions.length !== 1) throw new Error('إجراء تنبيه واحد في كل مرة');
  const [action] = actions;
  const current = deps.current();
  if (!current) throw new Error('لا يوجد تنبيه نشط الآن');
  if (action.operation === 'dismiss_all') {
    // Waiting cards first, while the current card still shields them from being shown.
    // A waiting card is only closed: recording a skip is possible for the displayed card alone.
    for (const alert of [...deps.queued()]) {
      // A snoozed re-ring has no key, and a key-less acknowledge would close the displayed card instead.
      if (alert.occurrenceKey) deps.acknowledge({ occurrenceKey: alert.occurrenceKey });
      else deps.removeQueued(alert.id);
    }
    dismiss(current, deps);
    return;
  }
  if (alertKeyOf(current) !== action.occurrenceKey) throw new Error('تغيّر التنبيه النشط — اطلب الإجراء من جديد');
  if (action.operation === 'dismiss_active') dismiss(current, deps);
  else if (action.operation === 'snooze_active') deps.snooze(current, action.minutes);
  else if (current.id.startsWith('charge_')) deps.stopChargeAlert();
  else {
    if (current.medicationId && !current.isTest && deps.blockEarlyDose(current)) {
      throw new Error('جرعة مبكرة — لم تُسجَّل. أكّدها من بطاقة العلاجات');
    }
    deps.acknowledge({ occurrenceKey: current.occurrenceKey, completeLocal: () => deps.complete(current) });
  }
}
