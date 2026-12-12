import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { getSpecialFastDay } from '../engines/prayerEngine';
import {
  loadSpecialFastDecisions,
  saveSpecialFastDecision,
  SPECIAL_FAST_DECISION_EVENT,
} from '../utils/specialFastDecisions';
import { GlassButton } from './ui/GlassButton';
import { FluentEmoji } from './FluentEmoji';
import { useBackPressHandler } from '../utils/useBackPressHandler';

/** Blocking day-before prompt for Arafah / Ashura. No outside-click or Esc dismiss: user must answer. */
export const SpecialFastPrompt: React.FC<{ todayCairoIso: string; activeTimeZone: string }> = ({
  todayCairoIso,
  activeTimeZone,
}) => {
  const [decisions, setDecisions] = useState(loadSpecialFastDecisions);

  useEffect(() => {
    const sync = () => setDecisions(loadSpecialFastDecisions());
    window.addEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
    return () => window.removeEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
  }, []);

  const target = useMemo(() => {
    const base = new Date(`${todayCairoIso}T12:00:00Z`);
    if (Number.isNaN(base.getTime())) return null;
    const tomorrowIso = new Date(base.getTime() + 86_400_000).toISOString().slice(0, 10);
    const special = getSpecialFastDay(tomorrowIso, activeTimeZone);
    if (!special || (special.id !== 'arafah' && special.id !== 'ashura')) return null;
    return { tomorrowIso, special };
  }, [todayCairoIso, activeTimeZone]);

  useBackPressHandler(Boolean(target) && !decisions[target?.tomorrowIso ?? ''], () => {});

  if (!target || decisions[target.tomorrowIso] || typeof document === 'undefined') return null;
  const name = target.special.id === 'arafah' ? 'عرفة' : 'عاشوراء';

  return createPortal(
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 p-4"
      role="alertdialog"
      aria-modal="true"
      dir="rtl"
    >
      <div className="glass-card w-full max-w-sm rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] p-5 text-center text-[var(--text-primary)]">
        <div className="mb-2 flex justify-center"><FluentEmoji emoji={target.special.emoji} size={36} /></div>
        <p className="text-base font-bold text-[var(--text-primary)] mb-4">غداً يوم {name} — هل تنوي الصيام؟</p>
        <div className="flex gap-3">
          <GlassButton
            variant="primary"
            size="md"
            onClick={() => saveSpecialFastDecision(target.tomorrowIso, 'fasting')}
            className="flex-1"
          >
            نعم
          </GlassButton>
          <button
            type="button"
            onClick={() => saveSpecialFastDecision(target.tomorrowIso, 'normal')}
            className="flex-1 min-h-[44px] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-primary)] font-semibold hover:bg-white/10 [html.theme-sun_&]:hover:bg-[var(--sun-hover)] cursor-pointer transition-colors"
          >
            لا
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
