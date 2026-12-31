import { tr } from '../../engines/i18nLive';
export function formatDurationLabel(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  if (safe === 0) return tr('بدون مدة', 'No duration');
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return tr(`${h} س ${m} د`, `${h}h ${m}m`);
  if (h > 0) return tr(`${h} ساعة`, `${h}h`);
  return tr(`${m} دقيقة`, `${m}m`);
}

export function formatCairoDayHeading(dateIso: string): string {
  const dt = new Date(`${dateIso}T12:00:00Z`);
  return new Intl.DateTimeFormat(tr('ar-EG', 'en-US'), {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(dt);
}

export function formatSecClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
