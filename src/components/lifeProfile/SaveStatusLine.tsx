import { useSyncStatus } from '../../app/stores/syncStatusStore';
import { getActiveTimeZone } from '../../engines/prayer/activeTimeZone';
import { formatEpochClock12h } from '../../engines/screenShieldEngine';
import { TimeText } from '../ui/TimeText';

/** Silent unless every background retry failed. One muted line, no banner or toast. */
export function SaveStatusLine() {
  const saveFailed = useSyncStatus((s) => s.syncErrorState === 'save_failed');
  const lastConfirmedSavedAt = useSyncStatus((s) => s.lastConfirmedSavedAt);
  if (!saveFailed) return null;
  return (
    <p role="status" className="dr-phone-meta text-xs text-[var(--text-muted)] leading-relaxed">
      آخر تغييراتك لم تصل إلى السحابة — تحقق من الاتصال وأبقِ التطبيق مفتوحًا.
      {lastConfirmedSavedAt !== null && (
        <> آخر حفظ مؤكد <TimeText value={formatEpochClock12h(lastConfirmedSavedAt, getActiveTimeZone())} /></>
      )}
    </p>
  );
}
