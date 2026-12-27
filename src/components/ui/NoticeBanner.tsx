import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FormSection } from '../medications/form/FormSection';

export type NoticeTone = 'warning' | 'danger' | 'success' | 'info';

const TONE: Record<NoticeTone, string> = {
  warning: 'border-[var(--dr-warning)]/35 bg-[color-mix(in_srgb,var(--dr-warning)_8%,var(--bg-canvas))] sun:bg-[var(--dr-warning)]/[0.08]',
  danger: 'border-[var(--dr-danger)]/40 bg-[color-mix(in_srgb,var(--dr-danger)_8%,var(--bg-canvas))] sun:bg-[var(--dr-danger)]/[0.08]',
  success: 'border-[var(--dr-success)]/30 bg-[color-mix(in_srgb,var(--dr-success)_6%,var(--bg-canvas))] sun:bg-[var(--dr-success)]/[0.06]',
  info: 'border-[var(--dr-aqua)]/30 bg-[color-mix(in_srgb,var(--dr-aqua)_6%,var(--bg-canvas))] sun:bg-[var(--dr-aqua)]/[0.06]',
};

const EXIT_MS = 320;

/**
 * Shared dashboard notice. Eases open and closed; `danger`/`warning` announce as alerts,
 * the rest as polite status. While hidden it leaves no layout gap.
 */
export function NoticeBanner({ tone, show = true, alert, flush, className = '', children }: {
  tone: NoticeTone;
  show?: boolean;
  /** Force `role="alert"`; defaults to alert for danger/warning. */
  alert?: boolean;
  /** Drop vertical padding when the content brings its own 44px row. */
  flush?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [lingering, setLingering] = useState(false);
  const wasShown = useRef(show);
  useEffect(() => {
    const was = wasShown.current;
    wasShown.current = show;
    if (show || !was) return undefined;
    setLingering(true);
    const id = window.setTimeout(() => setLingering(false), EXIT_MS);
    return () => window.clearTimeout(id);
  }, [show]);
  const urgent = alert ?? (tone === 'danger' || tone === 'warning');
  return (
    <div dir="rtl" className={show || lingering ? undefined : 'hidden'}>
      <FormSection show={show}>
        <div
          role={urgent ? 'alert' : 'status'}
          className={`rounded-xl border text-[13px] ${flush ? 'px-4' : 'px-4 py-3'} ${TONE[tone]} ${className}`.trim()}
        >
          {children}
        </div>
      </FormSection>
    </div>
  );
}
