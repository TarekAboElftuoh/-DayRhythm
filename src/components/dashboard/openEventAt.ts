import { formatMinutes24h } from '../../engines/prayerEngine';
import type { DashboardController } from './useDashboardController';

/** Opens the add-event modal prefilled with a day and a start minute. */
export function openEventAt(d: DashboardController, dateIso: string, startMin: number): void {
  d.setNewEvConfirmStep(false);
  d.setNewEvDate(dateIso);
  d.applyTime24To12hPicker(formatMinutes24h(startMin), d.setNewEvHour12, d.setNewEvMinute, d.setNewEvPeriod);
  d.setNewEvDuration(5);
  d.setNewEventModalOpen(true);
}
