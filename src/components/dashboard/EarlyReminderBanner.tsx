import React from 'react';
import { CircleAlert, X } from 'lucide-react';
import { GlassButton } from '../ui/GlassButton';
import { NoticeBanner } from '../ui/NoticeBanner';
import type { TomorrowAlertInfo } from '../../types/dayrhythm';
import { saveFlag } from '../../utils/persistedSetter';
import { useTr } from '../../engines/i18nLive';

export function EarlyReminderBanner({ alert }: { alert: TomorrowAlertInfo }) {
  const tr = useTr();
  const key = `dr.earlyReminder.dismissed.${alert.tomorrowIso}`;
  const [dismissed, setDismissed] = React.useState(() => {
    try { return localStorage.getItem(key) === '1'; }
    catch { return false; }
  });
  React.useEffect(() => {
    const syncDismissal = (event: StorageEvent) => {
      if (event.key === key && event.newValue === '1') setDismissed(true);
    };
    window.addEventListener('storage', syncDismissal);
    return () => window.removeEventListener('storage', syncDismissal);
  }, [key]);

  return (
    <NoticeBanner tone="info" show={!dismissed}>
      <div className="flex items-start gap-2">
        <CircleAlert size={16} strokeWidth={1.75} className="mt-1 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1 wrap-anywhere leading-relaxed">
          <p className="font-semibold text-ink">{alert.headlineAr}</p>
          <p className="text-[var(--text-muted)]">{alert.detailAr}</p>
        </div>
        <GlassButton
          variant="ghost" size="icon" className="shrink-0" aria-label={tr('إخفاء التذكير لهذا اليوم', 'Hide this reminder for today')}
          onClick={() => {
            saveFlag(key)(true);
            setDismissed(true);
          }}
        >
          <X size={16} aria-hidden="true" />
        </GlassButton>
      </div>
    </NoticeBanner>
  );
}
