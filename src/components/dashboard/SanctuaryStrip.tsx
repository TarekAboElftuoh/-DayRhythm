import { useId, useRef, useState } from 'react';
import { ChevronDown, VolumeX } from 'lucide-react';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { GlassButton } from '../ui/GlassButton';
import { NoticeBanner } from '../ui/NoticeBanner';
import { FormSection } from '../medications/form/FormSection';
import type { DashboardController } from './useDashboardController';
import { TimeText } from '../ui/TimeText';
import { useTr } from '../../engines/i18nLive';

function MobilePrayerSilence({ d }: { d: DashboardController }) {
  const tr = useTr();
  const [view, setView] = useState<'rest' | 'details' | 'confirm'>('rest');
  const trigger = useRef<HTMLButtonElement>(null);
  const endButton = useRef<HTMLButtonElement>(null);
  const detailsId = useId();
  const expanded = view !== 'rest';
  const back = () => {
    if (view === 'confirm') {
      setView('details');
      requestAnimationFrame(() => endButton.current?.focus());
    } else {
      setView('rest');
      trigger.current?.focus();
    }
  };
  useBackPressHandler(expanded, back, 'tab');

  return (
    <NoticeBanner tone="warning" alert={false} flush className="text-[var(--dr-warning)]">
      <button
        ref={trigger} type="button" aria-expanded={expanded} aria-controls={detailsId}
        onClick={() => setView(expanded ? 'rest' : 'details')}
        className="dr-press flex min-h-11 w-full items-center gap-2 text-start font-medium"
      >
        <VolumeX size={16} aria-hidden="true" />
        <span>{tr('صامت · وقت الصلاة', 'Silent · Prayer time')}</span>
        {d.activeSanctuary.endsAtMin !== undefined && (
          <span className="ms-auto whitespace-nowrap">{tr('حتى', 'Until')} <TimeText value={formatMinutes12h(d.activeSanctuary.endsAtMin, d.language)} /></span>
        )}
        <ChevronDown size={16} aria-hidden="true" className={`shrink-0 transition-transform duration-200 motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} />
      </button>
      <div id={detailsId}>
      <FormSection show={expanded} size={view}>
      <div className="space-y-2 pb-3">
        <p>{view === 'confirm' ? tr('هل تريد إنهاء الصمت المؤقت؟', 'End the temporary silence?') : tr(d.activeSanctuary.labelAr, 'Silenced for prayer time')}</p>
        <div className="flex flex-wrap gap-2">
          <GlassButton ref={endButton} variant="danger" size="sm" onClick={() => {
            if (view === 'details') setView('confirm');
            else {
              setView('rest');
              d.onCancelActiveSanctuaryEarly?.();
            }
          }}>
            {view === 'confirm' ? tr('تأكيد إنهاء الصمت', 'Confirm end') : tr('إنهاء الصمت', 'End silence')}
          </GlassButton>
          <GlassButton variant="ghost" size="sm" onClick={back}>{tr('تراجع', 'Back')}</GlassButton>
        </div>
      </div>
      </FormSection>
      </div>
    </NoticeBanner>
  );
}

export function SanctuaryStrip({ d }: { d: DashboardController }) {
  const tr = useTr();
  const {
    language, activeSanctuary, onSetQuietMode, onCancelActiveSanctuaryEarly,
    confirmCancelSanctuary, setConfirmCancelSanctuary,
  } = d;
  const isMobile = useIsMobileViewport();
  if (isMobile && activeSanctuary.type === 'prayer') {
    return <MobilePrayerSilence key={activeSanctuary.endsAtMin} d={d} />;
  }

  return (
    <NoticeBanner
      tone="warning" alert={false} show={activeSanctuary.type !== 'none'}
      className="text-[var(--dr-warning)] flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2 min-w-0">
        <VolumeX strokeWidth={1.75} className="w-4 h-4 shrink-0" />
        <span className="font-medium">
          {activeSanctuary.type === 'sleep' ? tr('وقت النوم', 'Sleep time') : tr(activeSanctuary.labelAr, activeSanctuary.type === 'prayer' ? 'Prayer time' : 'Meeting mode')}
          {activeSanctuary.endsAtMin !== undefined
            ? <> · {tr('حتى', 'until')} <TimeText value={formatMinutes12h(activeSanctuary.endsAtMin, language)} /></>
            : null}
        </span>
      </div>
      {activeSanctuary.type === 'meeting' && (
        <GlassButton
          variant="ghost" size="sm"
          onClick={() => onSetQuietMode('normal', 0)}
          className="shrink-0"
        >
          {tr('إنهاء', 'End')}
        </GlassButton>
      )}
      {(activeSanctuary.type === 'prayer' || activeSanctuary.type === 'sleep') && (
        <div dir={tr('rtl', 'ltr')} className="min-w-0 flex flex-wrap items-center gap-2">
          {!confirmCancelSanctuary ? (
            <GlassButton
              variant="danger" size="sm"
              onClick={() => setConfirmCancelSanctuary(true)}
              className="shrink-0"
            >
              {tr('إنهاء الصمت', 'End silence')}
            </GlassButton>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--dr-warning)]/40 bg-[var(--bg-surface)] px-3 py-2">
              <span className="text-[13px] text-ink">
                {tr('هل تريد إنهاء الصمت المؤقت؟', 'End the temporary silence?')}
              </span>
              <GlassButton
                variant="danger" size="sm"
                onClick={() => {
                  setConfirmCancelSanctuary(false);
                  onCancelActiveSanctuaryEarly?.();
                }}
              >
                {tr('إنهاء الصمت', 'End silence')}
              </GlassButton>
              <GlassButton
                variant="ghost" size="sm"
                onClick={() => setConfirmCancelSanctuary(false)}
              >
                {tr('تراجع', 'Back')}
              </GlassButton>
            </div>
          )}
        </div>
      )}
    </NoticeBanner>
  );
}
