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
  <div className="divide-y divide-white/[0.08] rounded-xl border border-white/10 bg-[#18181B] px-3 [html.theme-sun_&]:bg-white [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:divide-black/[0.06]">
    {plan.moves.map((mv) => (
      <div key={`mv-${mv.item.id}`} className="py-2.5 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-white [html.theme-sun_&]:text-zinc-900 truncate">
            <FluentEmoji emoji={mv.item.emoji} size={14} className="align-[-2px] me-1" />
            {mv.item.title}
          </span>
          <span className="shrink-0 font-mono-tabular text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a7a61] font-semibold">
            <bdi dir="ltr">+{mv.deltaMin}</bdi> د
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-zinc-400 [html.theme-sun_&]:text-zinc-600">
          <span className="font-mono-tabular line-through opacity-75">
            {formatMinutes12h(mv.prevStartMin, language)}
          </span>
          <ArrowLeft strokeWidth={1.75} className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span className="font-mono-tabular font-semibold text-zinc-100 [html.theme-sun_&]:text-zinc-900">
            {formatMinutes12h(mv.nextStartMin, language)}
          </span>
          {mv.hoppedLocked.length > 0 && (
            <span className="ms-auto rounded-full bg-white/[0.07] px-2 py-0.5 text-[11px] text-zinc-300 [html.theme-sun_&]:bg-black/[0.06] [html.theme-sun_&]:text-zinc-700">
              تجاوز: {mv.hoppedLocked.join('، ')}
            </span>
          )}
        </div>
      </div>
    ))}
    {plan.overflow.map((ov) => (
      <div key={`ov-${ov.item.id}`} className="py-2.5 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-white [html.theme-sun_&]:text-zinc-900 truncate">
            <FluentEmoji emoji={ov.item.emoji} size={14} className="align-[-2px] me-1" />
            {ov.item.title}
          </span>
          <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
            {overflowToTomorrow && ov.item.dayTaskId ? 'غداً' : 'قائمة التوظيف'}
          </span>
        </div>
        <div className="text-zinc-400 [html.theme-sun_&]:text-zinc-600">
          كان <span className="font-mono-tabular">{formatMinutes12h(ov.prevStartMin, language)}</span> · {ov.reasonAr}
        </div>
      </div>
    ))}
  </div>
);
