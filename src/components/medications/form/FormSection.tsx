import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface FormSectionProps {
  title: string;
  summary?: React.ReactNode;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
  focusOnMount?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * 56px-tall accordion section on mobile; always expanded on `lg:` desktop.
 */
export const FormSection: React.FC<FormSectionProps> = ({
  title,
  summary,
  icon,
  defaultOpen = false, focusOnMount,
  open: controlledOpen,
  onOpenChange,
  children,
  className = '',
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? internalOpen;

  const section = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!focusOnMount) return;
    const frame = requestAnimationFrame(() => {
      section.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusOnMount]);

  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <section ref={section} tabIndex={focusOnMount ? -1 : undefined} aria-label={title}
      dir="rtl"
      className={`rounded-2xl border border-hairline bg-well overflow-hidden ${className}`.trim()}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="dr-press dr-press--flat min-h-[56px] w-full flex items-center justify-between gap-3 px-4 py-2 text-start cursor-pointer lg:cursor-default lg:pointer-events-none"
      >
        <span className="flex items-center gap-2 min-w-0">
          {icon && (
            <span className="shrink-0 text-[var(--dr-aqua)]" aria-hidden="true">
              {icon}
            </span>
          )}
          <span className="text-sm font-semibold text-ink truncate">
            {title}
          </span>
        </span>
        <span className="flex items-center gap-2 min-w-0 shrink-0">
          {summary !== undefined && summary !== null && summary !== '' && (
            <span className="text-xs font-medium text-[var(--dr-aqua)] truncate max-w-[160px]">
              <bdi>{summary}</bdi>
            </span>
          )}
          <ChevronDown
            strokeWidth={1.75}
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 lg:hidden ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      <div className={`${isOpen ? 'block' : 'hidden'} lg:block px-4 pb-4 pt-1 space-y-3 border-t border-hairline`}>
        {children}
      </div>
    </section>
  );
};
