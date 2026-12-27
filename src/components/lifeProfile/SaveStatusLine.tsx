import { useSyncExternalStore } from 'react';
import { getActiveTimeZone } from '../../engines/prayer/activeTimeZone';
import { formatEpochClock12h } from '../../engines/screenShieldEngine';
import { getSaveStatus, subscribeSaveStatus } from '../../services/cloudState/saveStatus';
import { TimeText } from '../ui/TimeText';

/** Silent unless every background retry failed. One muted line, no banner or toast. */
export function SaveStatusLine() {
  const { exhausted, lastConfirmedSavedAt } = useSyncExternalStore(subscribeSaveStatus, getSaveStatus, getSaveStatus);
  if (!exhausted) return null;
  return (
    <p role="status" className="dr-phone-meta text-xs text-[var(--text-muted)] leading-relaxed">
      آخر تغييراتك لم تصل إلى السحابة — تحقق من الاتصال وأبقِ التطبيق مفتوحًا.
      {lastConfirmedSavedAt !== null && (
        <> آخر حفظ مؤكد <TimeText value={formatEpochClock12h(lastConfirmedSavedAt, getActiveTimeZone())} /></>
      )}
    </p>
  );
}
