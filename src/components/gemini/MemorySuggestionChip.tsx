import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { AlertTriangle, Check, LoaderCircle, RefreshCw, X } from 'lucide-react';
import type { MemorySettingConflict, NearDuplicateMatch } from '../../ai/memory/memoryConflicts';
import { GlassButton } from '../ui/GlassButton';

export type MemorySuggestionChipStatus = 'pending' | 'confirmed' | 'cancelled';

export interface MemorySuggestionChipProps {
  /** One or more Arabic prompt lines, e.g. «أفتكر: «القهوة قبل العصر بس»؟». */
  prompts: readonly string[];
  status: MemorySuggestionChipStatus;
  isBusy?: boolean;
  /** Primary action label override; defaults to «استبدال» on near-duplicate, else «حفظ». */
  acceptLabel?: string;
  dismissLabel?: string;
  confirmedText?: string;
  cancelledText?: string;
  /** When set, the chip warns about a near-duplicate and offers replace instead of duplicating. */
  duplicateMatch?: NearDuplicateMatch | null;
  /** When set, the chip displays «يتعارض مع إعداداتك» so live settings win. */
  settingConflict?: MemorySettingConflict | null;
  onAccept: () => void;
  onDismiss: () => void;
}

/**
 * Slim unified inline chip for Memory v2 suggestions:
 * - Gemini memory-only proposals («أفتكر: ...؟» with حفظ / لأ)
 * - Local edit/correction signals (same chip, zero AI requests)
 * - Near-duplicate replacement («استبدال») and live-settings conflict notice
 */
export const MemorySuggestionChip: React.FC<MemorySuggestionChipProps> = ({
  prompts,
  status,
  isBusy = false,
  acceptLabel,
  dismissLabel = 'لأ',
  confirmedText = 'تم الحفظ في الذاكرة',
  cancelledText = 'تم التخطي',
  duplicateMatch,
  settingConflict,
  onAccept,
  onDismiss,
}) => {
  const reduce = useReducedMotion();
  if (prompts.length === 0) return null;

  const isReplace = Boolean(duplicateMatch);
  const primaryLabel = acceptLabel ?? (isReplace ? 'استبدال' : 'حفظ');
  const enterAnim = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.16 } }
    : { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -2 }, transition: { duration: 0.18 } };

  return (
    <div dir="rtl" className="mt-2.5 border-t border-hairline pt-2.5">
      <AnimatePresence mode="wait" initial={false}>
        {status === 'pending' ? (
          <m.div
            key="pending"
            {...enterAnim}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-[var(--bg-surface)] px-3 py-2 text-xs"
          >
            <div className="min-w-0 grow basis-full space-y-1 sm:basis-0">
              {prompts.map((line, idx) => (
                <p key={idx} className="leading-snug text-ink break-words">
                  <bdi>{line}</bdi>
                </p>
              ))}
              {duplicateMatch && (
                <p className="text-[11px] leading-snug text-[var(--dr-aqua)] break-words">
                  مشابه لذكرى محفوظة: «<bdi>{duplicateMatch.existingText}</bdi>» — استبدال؟
                </p>
              )}
              {settingConflict && (
                <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dr-warning)]">
                  <AlertTriangle strokeWidth={1.75} className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{settingConflict.labelAr}</span>
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <GlassButton
                variant="primary"
                size="sm"
                disabled={isBusy}
                onClick={onAccept}
                className="min-h-[44px] pointer-fine:sm:min-h-[34px] px-3 text-xs"
              >
                {isBusy ? (
                  <LoaderCircle strokeWidth={1.75} className="size-3.5 animate-spin" aria-hidden="true" />
                ) : isReplace ? (
                  <RefreshCw strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
                ) : (
                  <Check strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
                )}
                <span>{primaryLabel}</span>
              </GlassButton>
              <GlassButton
                variant="ghost"
                size="sm"
                disabled={isBusy}
                onClick={onDismiss}
                className="min-h-[44px] pointer-fine:sm:min-h-[34px] px-2.5 text-xs text-[var(--text-muted)]"
              >
                <X strokeWidth={1.75} className="size-3.5" aria-hidden="true" />
                <span>{dismissLabel}</span>
              </GlassButton>
            </div>
          </m.div>
        ) : status === 'confirmed' ? (
          <m.div
            key="confirmed"
            {...enterAnim}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hairline bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--dr-success)]"
          >
            <Check strokeWidth={1.75} className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{confirmedText}</span>
          </m.div>
        ) : (
          <m.div
            key="cancelled"
            {...enterAnim}
            className="inline-flex items-center gap-1.5 px-1 text-xs text-[var(--text-muted)]"
          >
            <span>{cancelledText}</span>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};
