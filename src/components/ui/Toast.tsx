import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

const TONE: Record<ToastTone, { Icon: typeof Info; iconClass: string }> = {
  success: { Icon: CheckCircle2, iconClass: 'text-[var(--dr-success)]' },
  error: { Icon: XCircle, iconClass: 'text-[var(--dr-danger)]' },
  warning: { Icon: AlertTriangle, iconClass: 'text-[var(--dr-warning)]' },
  info: { Icon: Info, iconClass: 'text-[var(--dr-aqua)]' },
};

type ToastProps = { message: string; tone?: ToastTone };

function ToastContent({ message, tone = 'info' }: ToastProps) {
  const toastRef = useRef<HTMLDivElement>(null);
  const { Icon, iconClass } = TONE[tone];

  useLayoutEffect(() => {
    const toast = toastRef.current;
    if (!toast) return;

    let banner: Element | null = null;
    const position = () => {
      const bottom = banner?.getBoundingClientRect().bottom ?? 0;
      toast.style.top = bottom > 0
        ? `max(calc(env(safe-area-inset-top) + 4rem), ${bottom + 8}px)`
        : '';
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    const findBanner = () => {
      const next = document.querySelector('[data-update-banner]');
      if (next === banner) return;
      resize?.disconnect();
      banner = next;
      if (banner) resize?.observe(banner);
      position();
    };

    findBanner();
    const changes = typeof MutationObserver === 'undefined' ? null : new MutationObserver(findBanner);
    changes?.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['data-update-banner'],
    });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      changes?.disconnect();
      resize?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, []);

  return (
    <div
      ref={toastRef}
      role="status"
      className="pointer-events-none fixed z-[45] inset-x-7 top-[calc(env(safe-area-inset-top)+4rem)] mx-auto w-fit max-w-[min(32rem,calc(100%-3.5rem))] rounded-xl border border-[var(--dr-hairline)] bg-[var(--dr-modal-surface)] px-4 py-3 flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]"
    >
      <Icon className={`w-4 h-4 shrink-0 ${iconClass}`} strokeWidth={1.75} aria-hidden="true" />
      <span dir="auto" className="min-w-0 break-words">{message}</span>
    </div>
  );
}

export function Toast(props: ToastProps) {
  return typeof document === 'undefined' ? null : createPortal(<ToastContent {...props} />, document.body);
}
