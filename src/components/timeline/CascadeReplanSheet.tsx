import React, { useState } from 'react';
import { useSheetSweep } from './useSheetSweep';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { FastForward, X } from 'lucide-react';
import type { AppLanguage } from '../../types/rhythm/core';
import type { CascadeReplanPlan } from '../../engines/rhythm/cascadeReplan';
import { haptic } from '../../services/hapticBridge';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { GlassButton } from '../ui/GlassButton';
import { useModalMotion } from '../ui/modalMotion';
import { sheetBackdrop, sheetHandle, sheetPanel } from '../ui/sheetTokens';
import { CascadePreviewList } from './CascadePreviewList';
import { CascadeShiftControl } from './CascadeShiftControl';
import { CascadeUndoToast, type CascadeUndoToastState } from './CascadeUndoToast';

export interface CascadeReplanSheetProps {
  open: boolean;
  isApplying: boolean;
  plan: CascadeReplanPlan;
  shiftMin: number;
  onShiftChange: (min: number) => void;
  language: AppLanguage;
  canPostponeTomorrow: boolean;
  onClose: () => void;
  onApply: (overflowToTomorrow: boolean) => Promise<void>;
  undoToast: CascadeUndoToastState | null;
  onUndo: () => void;
}

/** Portaled preview/confirm sheet and single-step undo toast for cascade replan. */
export const CascadeReplanSheet: React.FC<CascadeReplanSheetProps> = ({
  open, isApplying, plan, shiftMin, onShiftChange, language, canPostponeTomorrow, onClose, onApply, undoToast, onUndo,
}) => {
  const [overflowToTomorrow, setOverflowToTomorrow] = useState(false);
  const motion = useModalMotion();
  const panelRef = useSheetSweep(open);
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
            className={sheetBackdrop}
            onClick={() => { if (!isApplying) onClose(); }}
          >
            <m.div
              ref={panelRef} data-sweep-scope="modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cascade-replan-title"
              dir="rtl"
              {...motion.sheet}
              onClick={(e) => e.stopPropagation()}
              className={`${sheetPanel} h-[min(600px,88dvh)] [letter-spacing:0]`}
            >
              <div className={sheetHandle} aria-hidden="true" />

              <div className="flex min-h-0 flex-1 flex-col gap-2 p-4">
                <div className="flex shrink-0 items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FastForward strokeWidth={1.75} className="w-4 h-4 shrink-0 text-[var(--dr-aqua)]" aria-hidden="true" />
                    <h3 id="cascade-replan-title" className="text-sm font-bold text-[var(--text-primary)] truncate">
                      إزاحة الجدول
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={isApplying}
                    aria-label="إغلاق"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors [html.theme-sun_&]:text-[var(--text-muted)]"
                  >
                    <X strokeWidth={1.75} className="w-4 h-4" />
                  </button>
                </div>

                <CascadeShiftControl shiftMin={shiftMin} onChange={onShiftChange} disabled={isApplying} />
                <p className="shrink-0 text-xs text-[var(--text-muted)]">
                  {plan.summaryAr}
                </p>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain">
                  {hasTaskOverflow && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white p-1">
                      {[
                        { tomorrow: false, label: 'الفائض للتوظيف' },
                        { tomorrow: true, label: 'ترحيل الفائض لغداً' },
                      ].map((opt) => (
                        <button
                          key={String(opt.tomorrow)}
                          type="button"
                          disabled={isApplying}
                          aria-pressed={overflowToTomorrow === opt.tomorrow}
                          onClick={() => { haptic('tick'); setOverflowToTomorrow(opt.tomorrow); }}
                          className={`min-h-[44px] rounded-lg px-2 text-xs font-medium cursor-pointer transition-colors ${
                            overflowToTomorrow === opt.tomorrow
                              ? 'bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] border border-[var(--dr-aqua)]/40 font-semibold'
                              : 'text-[var(--text-muted)] border border-transparent hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {hasChanges && (
                    <CascadePreviewList plan={plan} language={language} overflowToTomorrow={overflowToTomorrow && hasTaskOverflow} />
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2 pt-1">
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
                    className="min-h-[44px] px-4 rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-primary)] text-xs sm:text-sm font-medium hover:text-[var(--text-primary)] cursor-pointer transition-colors [html.theme-sun_&]:text-[var(--text-muted)]"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>

      <CascadeUndoToast undoToast={undoToast} onUndo={onUndo} />
    </>,
    document.body,
  );
};
