import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface FormSectionProps {
  title: string;
  summary?: React.ReactNode;
  icon?: React.ReactNode;
  defaultOpen?: boolean;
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
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  children,
  className = '',
}) => {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? internalOpen;

  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <section
      dir="rtl"
      className={`rounded-2xl border border-white/[0.08] bg-[#18181B]/70 [html.theme-sun_&]:bg-white/80 [html.theme-sun_&]:border-black/10 overflow-hidden ${className}`.trim()}
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="min-h-[56px] w-full flex items-center justify-between gap-3 px-4 py-2 text-start cursor-pointer lg:cursor-default lg:pointer-events-none"
      >
        <span className="flex items-center gap-2 min-w-0">
          {icon && (
            <span className="shrink-0 text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a7a61]" aria-hidden="true">
              {icon}
            </span>
          )}
          <span className="text-sm font-semibold text-white [html.theme-sun_&]:text-black truncate">
            {title}
          </span>
        </span>
        <span className="flex items-center gap-2 min-w-0 shrink-0">
          {summary !== undefined && summary !== null && summary !== '' && (
            <span className="text-xs font-medium text-[var(--dr-aqua)] [html.theme-sun_&]:text-[#0a7a61] truncate max-w-[160px]">
              <bdi>{summary}</bdi>
            </span>
          )}
          <ChevronDown
            strokeWidth={1.75}
            aria-hidden="true"
            className={`w-4 h-4 shrink-0 text-zinc-400 [html.theme-sun_&]:text-zinc-600 transition-transform duration-150 lg:hidden ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </span>
      </button>

      <div className={`${isOpen ? 'block' : 'hidden'} lg:block px-4 pb-4 pt-1 space-y-3 border-t border-white/[0.06] [html.theme-sun_&]:border-black/[0.06]`}>
        {children}
      </div>
    </section>
  );
};
