import { VolumeX } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { GlassButton } from '../ui/GlassButton';
import type { DashboardController } from './useDashboardController';

export function SanctuaryStrip({ d }: { d: DashboardController }) {
  const {
    language, activeSanctuary, onSetQuietMode, onCancelActiveSanctuaryEarly,
    confirmCancelSanctuary, setConfirmCancelSanctuary,
  } = d;
  if (activeSanctuary.type === 'none') return null;

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[13px] text-[var(--dr-warning)] flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <VolumeX strokeWidth={1.75} className="w-4 h-4 shrink-0" />
        <span className="font-medium">
          {activeSanctuary.type === 'sleep' ? 'وقت النوم' : activeSanctuary.labelAr}
          {activeSanctuary.endsAtMin !== undefined
            ? <> · حتى <bdi dir="ltr">{formatMinutes12h(activeSanctuary.endsAtMin, language)}</bdi></>
            : null}
        </span>
      </div>
      {activeSanctuary.type === 'meeting' && (
        <GlassButton
          variant="ghost" size="sm"
          onClick={() => onSetQuietMode('normal', 0)}
          className="shrink-0"
        >
          إنهاء
        </GlassButton>
      )}
      {(activeSanctuary.type === 'prayer' || activeSanctuary.type === 'sleep') && (
        <div dir="rtl" className="min-w-0 flex flex-wrap items-center gap-2">
          {!confirmCancelSanctuary ? (
            <GlassButton
              variant="danger" size="sm"
              onClick={() => setConfirmCancelSanctuary(true)}
              className="shrink-0"
            >
              إنهاء الصمت
            </GlassButton>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/40 bg-[var(--bg-surface)] px-3 py-2">
              <span className="text-[13px] text-[var(--text-primary)]">
                هل تريد إنهاء الصمت المؤقت؟
              </span>
              <GlassButton
                variant="danger" size="sm"
                onClick={() => {
                  setConfirmCancelSanctuary(false);
                  onCancelActiveSanctuaryEarly?.();
                }}
              >
                إنهاء الصمت
              </GlassButton>
              <GlassButton
                variant="ghost" size="sm"
                onClick={() => setConfirmCancelSanctuary(false)}
              >
                تراجع
              </GlassButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
