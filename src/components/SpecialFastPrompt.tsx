import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getSpecialFastDay } from '../engines/prayerEngine';
import {
  loadSpecialFastDecisions,
  saveSpecialFastDecision,
  SPECIAL_FAST_DECISION_EVENT,
} from '../utils/specialFastDecisions';
import { GlassButton } from './ui/GlassButton';
import { PcModalFrame } from './ui/PcModalFrame';
import { FluentEmoji } from './FluentEmoji';

/** "Later" is per device and memory-only: the question returns on the next launch, or after 3 hours in the app. */
const LATER_MS = 3 * 60 * 60_000;

/** Day-before question for Arafah / Ashura. Back, Escape and «لاحقًا» postpone it; an outside tap does nothing. */
export const SpecialFastPrompt: React.FC<{ todayCairoIso: string; activeTimeZone: string }> = ({
  todayCairoIso,
  activeTimeZone,
}) => {
  const [decisions, setDecisions] = useState(loadSpecialFastDecisions);
  const [postponed, setPostponed] = useState(false);
  const askAgainAt = useRef(0);

  useEffect(() => {
    const sync = () => setDecisions(loadSpecialFastDecisions());
    window.addEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
    return () => window.removeEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!postponed) return undefined;
    const askIfDue = () => {
      if (document.visibilityState === 'visible' && Date.now() >= askAgainAt.current) setPostponed(false);
    };
    const timer = window.setTimeout(askIfDue, LATER_MS);
    document.addEventListener('visibilitychange', askIfDue);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', askIfDue);
    };
  }, [postponed]);

  const target = useMemo(() => {
    const base = new Date(`${todayCairoIso}T12:00:00Z`);
    if (Number.isNaN(base.getTime())) return null;
    const tomorrowIso = new Date(base.getTime() + 86_400_000).toISOString().slice(0, 10);
    const special = getSpecialFastDay(tomorrowIso, activeTimeZone);
    if (!special || (special.id !== 'arafah' && special.id !== 'ashura')) return null;
    return { tomorrowIso, special };
  }, [todayCairoIso, activeTimeZone]);

  const name = target?.special.id === 'arafah' ? 'عرفة' : 'عاشوراء';
  const later = () => {
    askAgainAt.current = Date.now() + LATER_MS;
    setPostponed(true);
  };

  return (
    <PcModalFrame
      isOpen={target !== null && !decisions[target.tomorrowIso] && !postponed}
      onEscape={later}
      dir="rtl"
      ariaLabel={`صيام يوم ${name}`}
      backdropClassName="fixed inset-0 z-[300] flex items-center justify-center bg-[var(--backdrop-scrim)] px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]"
      panelClassName="w-full max-w-sm overflow-clip rounded-2xl border bg-[var(--dr-modal-surface)] border-hairline p-5 text-center text-ink"
    >
      {target && (
        <>
          <div className="mb-2 flex justify-center"><FluentEmoji emoji={target.special.emoji} size={36} /></div>
          <p className="text-base font-bold text-ink mb-4">غداً يوم {name} — هل تنوي الصيام؟</p>
          <div className="flex gap-3">
            <GlassButton variant="primary" size="md" onClick={() => saveSpecialFastDecision(target.tomorrowIso, 'fasting')} className="flex-1">
              نعم
            </GlassButton>
            <GlassButton size="md" onClick={() => saveSpecialFastDecision(target.tomorrowIso, 'normal')} className="flex-1">
              لا
            </GlassButton>
          </div>
          <GlassButton variant="ghost" size="md" onClick={later} className="mt-2 w-full">لاحقًا</GlassButton>
        </>
      )}
    </PcModalFrame>
  );
};
