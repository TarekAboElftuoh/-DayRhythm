import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export interface GlassAccordionProps {
  title: string;
  summary?: ReactNode;
  icon?: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}

/** Disclosure that parts open on a CSS grid track. Children mount on first open and then stay. */
export function GlassAccordion({
  title, summary, icon, open, defaultOpen = false, onOpenChange, children, className = '',
}: GlassAccordionProps) {
  const [internal, setInternal] = useState(defaultOpen);
  const isOpen = open ?? internal;
  const [mounted, setMounted] = useState(isOpen);
  if (isOpen && !mounted) setMounted(true);
  const headerId = useId();
  const bodyId = useId();

  const toggle = () => {
    if (open === undefined) setInternal(!isOpen);
    onOpenChange?.(!isOpen);
  };

  return (
    <div className={`dr-rim rounded-2xl border bg-well transition-colors duration-200 ${isOpen ? 'border-[var(--dr-aqua)]/30' : 'border-hairline'} ${className}`.trim()}>
      <button
        id={headerId}
        type="button"
        aria-expanded={isOpen}
        aria-controls={bodyId}
        onClick={toggle}
        className="dr-press flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-2xl px-4 py-2 text-start"
      >
        <span className="flex min-w-0 items-center gap-2 dr-phone-body text-sm font-semibold text-ink">
          {icon && <span aria-hidden="true" className="shrink-0 text-[var(--dr-aqua)]">{icon}</span>}
          <span className="truncate">{title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {summary && <span className="dr-phone-meta text-xs font-medium text-[var(--dr-aqua)]">{summary}</span>}
          <ChevronDown
            aria-hidden="true"
            strokeWidth={1.75}
            className={`size-4 text-[var(--text-muted)] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      <div
        id={bodyId}
        role="region"
        aria-labelledby={headerId}
        inert={!isOpen}
        data-open={isOpen}
        className="glass-accordion__body"
      >
        <div className="min-h-0 overflow-hidden">
          {mounted && <div className="space-y-3 px-4 pb-4 pt-1">{children}</div>}
        </div>
      </div>
    </div>
  );
}
