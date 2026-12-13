import React from 'react';
import { ArrowLeft } from 'lucide-react';
import type { AppLanguage } from '../../types/rhythm/core';
import { formatMinutes12h } from '../../engines/prayer/formatting';
import type { CascadeReplanPlan } from '../../engines/rhythm/cascadeReplan';
import { FluentEmoji } from '../FluentEmoji';

interface CascadePreviewListProps {
  plan: CascadeReplanPlan;
  language: AppLanguage;
  overflowToTomorrow: boolean;
}

export const CascadePreviewList: React.FC<CascadePreviewListProps> = ({ plan, language, overflowToTomorrow }) => (
  <div className="divide-y divide-[var(--border-locked)] rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 [html.theme-sun_&]:divide-[var(--sun-hairline)]">
    {plan.moves.map((mv) => (
      <div key={`mv-${mv.item.id}`} className="py-2.5 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[var(--text-primary)] truncate">
            <FluentEmoji emoji={mv.item.emoji} size={14} className="align-[-2px] me-1" />
            <bdi>{mv.item.title}</bdi>
          </span>
          <span className="shrink-0 font-mono-tabular text-[var(--dr-aqua)] font-semibold">
            <bdi dir="ltr">{mv.deltaMin > 0 ? '+' : ''}{mv.deltaMin}</bdi> د
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[var(--text-muted)]">
          <span className="font-mono-tabular line-through opacity-75">
            <bdi>{formatMinutes12h(mv.prevStartMin, language)}</bdi>
          </span>
          <ArrowLeft strokeWidth={1.75} className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
            <bdi>{formatMinutes12h(mv.nextStartMin, language)}</bdi>
          </span>
          {mv.hoppedLocked.length > 0 && (
            <span className="ms-auto rounded-full bg-[var(--border-locked)] px-2 py-0.5 text-[11px] text-[var(--text-primary)]">
              تجاوز {mv.hoppedLocked.join('، ')}
            </span>
          )}
        </div>
      </div>
    ))}
    {plan.overflow.map((ov) => (
      <div key={`ov-${ov.item.id}`} className="py-2.5 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[var(--text-primary)] truncate">
            <FluentEmoji emoji={ov.item.emoji} size={14} className="align-[-2px] me-1" />
            <bdi>{ov.item.title}</bdi>
          </span>
          <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300 [html.theme-sun_&]:text-amber-800">
            {overflowToTomorrow && ov.item.dayTaskId ? 'غداً' : 'غير مجدول'}
          </span>
        </div>
        <div className="text-[var(--text-muted)]">
          كان <span className="font-mono-tabular"><bdi>{formatMinutes12h(ov.prevStartMin, language)}</bdi></span> · {ov.reasonAr}
        </div>
      </div>
    ))}
  </div>
);
