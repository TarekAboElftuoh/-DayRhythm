import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { ArrowLeft, Clock, Undo2, X } from 'lucide-react';
import type { AppLanguage } from '../../types/rhythm/core';
import { formatMinutes12h } from '../../engines/prayer/formatting';
import type { CascadeReplanPlan } from '../../engines/rhythm/cascadeReplan';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { FluentEmoji } from '../FluentEmoji';
import { GlassButton } from '../ui/GlassButton';
import { useModalMotion } from '../ui/modalMotion';
import { SPRING_SNAPPY } from './types';

export interface CascadeUndoToastState {
  readonly movedCount: number;
  readonly overflowCount: number;
}

export interface CascadeReplanSheetProps {
  open: boolean;
  isApplying: boolean;
  plan: CascadeReplanPlan;
  language: AppLanguage;
  canPostponeTomorrow: boolean;
  onClose: () => void;
  onApply: (overflowToTomorrow: boolean) => Promise<void>;
  undoToast: CascadeUndoToastState | null;
  onUndo: () => void;
}

/** Portaled preview/confirm sheet and single-step undo toast for guilt-free +15m cascade replan. */
export const CascadeReplanSheet: React.FC<CascadeReplanSheetProps> = ({
  open, isApplying, plan, language, canPostponeTomorrow, onClose, onApply, undoToast, onUndo,
}) => {
  const [overflowToTomorrow, setOverflowToTomorrow] = useState(false);
  const motion = useModalMotion();
  useBackPressHandler(open, () => { if (!isApplying) onClose(); }, 'sheet');

  if (typeof document === 'undefined') return null;

  const hasTaskOverflow = canPostponeTomorrow && plan.overflow.some((o) => Boolean(o.item.dayTaskId));
  const hasChanges = plan.moves.length > 0 || plan.overflow.length > 0;

  return createPortal(
    <>
      <AnimatePresence>
        {open && (
          <m.div
            {...motion.backdrop}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/90 p-0 sm:p-4"
            onClick={() => { if (!isApplying) onClose(); }}
          >
            <m.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="cascade-replan-title"
              dir="rtl"
              {...motion.sheet}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-white/10 bg-[#000000] p-4 sm:p-5 space-y-3.5 [letter-spacing:0] [html.theme-sun_&]:bg-[#eef1f4] [html.theme-sun_&]:border-black/10"
            >
              <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" aria-hidden="true" />

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
                  <h3 id="cascade-replan-title" className="text-sm font-bold text-white [html.theme-sun_&]:text-zinc-900 truncate">
                    إزاحة الجدول <bdi dir="ltr" className="font-mono-tabular text-[var(--dr-aqua)]">+{plan.shiftMin}</bdi> د
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isApplying}
                  aria-label="إغلاق"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white cursor-pointer transition-colors"
                >
                  <X strokeWidth={1.75} className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-zinc-400 leading-relaxed [html.theme-sun_&]:text-zinc-600">
                {plan.summaryAr} — الصلوات والنوم والمواعيد الثابتة لا تتغير، والفراغات تمتص الفارق تلقائياً.
              </p>

              {hasTaskOverflow && (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#18181B] p-1 [html.theme-sun_&]:border-black/10 [html.theme-sun_&]:bg-black/[0.04]">
                  {[
                    { tomorrow: false, label: 'الفائض للتوظيف' },
                    { tomorrow: true, label: 'ترحيل الفائض لغداً' },
                  ].map((opt) => (
                    <button
                      key={String(opt.tomorrow)}
                      type="button"
                      aria-pressed={overflowToTomorrow === opt.tomorrow}
                      onClick={() => { haptic('tick'); setOverflowToTomorrow(opt.tomorrow); }}
                      className={`min-h-[44px] rounded-lg px-2 text-xs font-medium cursor-pointer transition-colors ${
                        overflowToTomorrow === opt.tomorrow
                          ? 'bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] border border-[var(--dr-aqua)]/40 font-semibold'
                          : 'text-zinc-400 border border-transparent hover:text-zinc-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {hasChanges && (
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
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <GlassButton
                  variant="primary"
                  size="md"
                  onClick={() => void onApply(overflowToTomorrow)}
                  disabled={isApplying || !hasChanges}
                  className="flex-1 min-h-[44px] text-xs sm:text-sm"
                >
                  {isApplying ? 'جارٍ التحديث...' : 'تأكيد الإزاحة'}
                </GlassButton>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isApplying}
                  className="min-h-[44px] px-4 rounded-xl border border-white/10 text-zinc-300 text-xs sm:text-sm font-medium hover:text-white cursor-pointer transition-colors"
                >
                  إلغاء
                </button>
              </div>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {undoToast && (
          <m.div
            role="status"
            aria-live="polite"
            dir="rtl"
            initial={{ opacity: 0, y: 16, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: 12, x: '-50%' }}
            transition={SPRING_SNAPPY}
            className="fixed bottom-[calc(11.25rem+env(safe-area-inset-bottom))] sm:bottom-24 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full border border-white/15 bg-[#18181B] px-4 py-1.5 text-xs text-zinc-100 [letter-spacing:0]"
          >
            <span className="truncate font-medium">
              تمت إزاحة <bdi dir="ltr" className="font-mono-tabular">{undoToast.movedCount}</bdi>
              {undoToast.overflowCount > 0 ? <> · فائض <bdi dir="ltr" className="font-mono-tabular">{undoToast.overflowCount}</bdi></> : null}
            </span>
            <button
              type="button"
              onClick={() => { haptic('click'); onUndo(); }}
              className="min-h-[44px] inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--dr-aqua)]/15 px-3 font-bold text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/25 cursor-pointer transition-colors"
            >
              <Undo2 strokeWidth={1.75} className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تراجع</span>
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </>,
    document.body,
  );
};
