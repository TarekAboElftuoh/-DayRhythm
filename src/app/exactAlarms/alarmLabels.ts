/** Names shared by the phone (native alarms) and the PC / web cards. */

export const SUHOOR_EMOJI = '🌙';
export const SUHOOR_TITLE_AR = 'منبه السحور';

/** Order matters: `sleep_nap_wake_` before `sleep_`. Mirrored natively by AlarmCardStyle.categoryLabel. */
const PREFIX_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['wake_', 'منبه الاستيقاظ'],
  ['suhoor_', SUHOOR_TITLE_AR],
  ['sleep_nap_wake_', 'منبه القيلولة'],
  ['sleep_', 'منبه النوم'],
  ['sunlight_', 'ضوء الشمس'],
  ['solar_', 'مواقيت شمسية'],
];

/** Category label of wake / Suhoor / sleep / nap / sun alarms; undefined leaves the native kind label. */
export function sourceLabelForAlarmId(alarmId: string): string | undefined {
  return PREFIX_LABELS.find(([prefix]) => alarmId.startsWith(prefix))?.[1];
}
