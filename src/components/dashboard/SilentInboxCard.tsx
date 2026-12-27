import { Bell, BellOff } from 'lucide-react';
import { TASK_SOUND_META } from '../../engines/audioEngine';
import { EmptyState } from '../ui/EmptyState';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';
import { TimeText } from '../ui/TimeText';

export function SilentInboxCard({ d }: { d: DashboardController }) {
  const { showSilentInbox, silentNotifications, onClearSilentNotifications, setShowSilentInbox } = d;

  return (
    <section
      id="dashboard-silent-inbox"
      aria-label="الإشعارات الصامتة"
      hidden={!showSilentInbox}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] [html:not(.theme-sun)_&]:bg-[#030D0D] p-4 text-[13px]"
    >
      {showSilentInbox && (silentNotifications.length === 0 ? (
        <EmptyState icon={BellOff} title="لا إشعارات صامتة" />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-ink">
              الإشعارات الصامتة <bdi dir="ltr">({silentNotifications.length})</bdi>
            </h2>
            <GlassButton
              variant="danger" size="sm"
              onClick={() => {
                onClearSilentNotifications();
                setShowSilentInbox(false);
              }}
            >
              مسح الكل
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
                      {hasTitle ? sn.title : meta?.labelAr ?? 'تنبيه مجدول'}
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
      ))}
    </section>
  );
}
