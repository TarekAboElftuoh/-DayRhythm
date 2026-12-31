import { Bell, BellOff } from 'lucide-react';
import { TASK_SOUND_META } from '../../engines/audioEngine';
import { EmptyState } from '../ui/EmptyState';
import { Reveal } from '../ui/Reveal';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';
import { TimeText } from '../ui/TimeText';
import { useTr } from '../../engines/i18nLive';

export function SilentInboxCard({ d }: { d: DashboardController }) {
  const tr = useTr();
  const { showSilentInbox, silentNotifications, onClearSilentNotifications, setShowSilentInbox } = d;

  return (
    <Reveal show={showSilentInbox}>
    <section
      id="dashboard-silent-inbox"
      aria-label={tr('الإشعارات الصامتة', 'Silent notifications')}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 text-[13px]"
    >
      {silentNotifications.length === 0 ? (
        <EmptyState icon={BellOff} title={tr('لا إشعارات صامتة', 'No silent notifications')} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-ink">
              {tr('الإشعارات الصامتة', 'Silent notifications')} <bdi dir="ltr">({silentNotifications.length})</bdi>
            </h2>
            <GlassButton
              variant="danger" size="sm"
              onClick={() => {
                onClearSilentNotifications();
                setShowSilentInbox(false);
              }}
            >
              {tr('مسح الكل', 'Clear all')}
            </GlassButton>
          </div>
          <ul className="mt-2 max-h-48 divide-y divide-[var(--border-subtle)] sun:divide-hairline overflow-y-auto">
            {silentNotifications.map((sn) => {
              const meta = TASK_SOUND_META[sn.soundCategory];
              const hasTitle = /[^\p{Extended_Pictographic}\uFE0F\u200D\s]/u.test(sn.title || '');
              const shortDesc = sn.description || sn.reasonAr;
              return (
                <li key={sn.id} className="flex items-start justify-between gap-3 py-2">
                  <Bell size={16} strokeWidth={1.5} className="mt-1 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <bdi className="block truncate font-semibold text-ink">
                      {hasTitle ? sn.title : tr(meta?.labelAr ?? 'تنبيه مجدول', 'Scheduled alert')}
                    </bdi>
                    {shortDesc && (
                      <div className="mt-1 line-clamp-1 text-[var(--text-muted)]">
                        {shortDesc}
                        {sn.description && sn.reasonAr ? ' · ' + sn.reasonAr : ''}
                      </div>
                    )}
                  </div>
                  <TimeText className="shrink-0 whitespace-nowrap font-mono-tabular text-xs text-[var(--text-muted)]" value={sn.time12h} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
    </Reveal>
  );
}
