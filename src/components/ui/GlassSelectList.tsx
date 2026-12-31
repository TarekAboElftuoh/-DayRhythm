import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { nextRovingIndex } from './rovingIndex';

export interface GlassSelectListProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onSelect: (id: T) => void;
  onClose: () => void;
  /** Two columns read top to bottom, so arrow keys still walk the options in order. */
  twoColumns?: boolean;
}

const VERTICAL: Record<string, string> = { ArrowDown: 'ArrowRight', ArrowUp: 'ArrowLeft', Home: 'Home', End: 'End' };

export function GlassSelectList<T extends string>({ label, value, options, onSelect, onClose, twoColumns }: GlassSelectListProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  const selected = Math.max(0, options.findIndex((option) => option.id === value));

  // One frame later: an outer drawer's focus trap must have handed over first.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      listRef.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Stops here, so a surrounding modal never sees Escape or Tab.
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]'));
    const index = rows.findIndex((row) => row === event.target);
    const next = nextRovingIndex(VERTICAL[event.key] ?? '', index, rows.length, false);
    if (index < 0 || next === null) return;
    event.preventDefault();
    rows[next].focus();
  };

  return (
    <div ref={listRef} data-dr-portal-menu role="listbox" aria-label={label} onKeyDown={handleKeyDown} dir="rtl" className={twoColumns ? 'columns-2 gap-1 *:break-inside-avoid' : undefined}>
      {options.map((option, index) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            role="option"
            aria-selected={active}
            tabIndex={index === selected ? 0 : -1}
            onClick={() => onSelect(option.id)}
            className={`dr-press flex min-h-12 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-start dr-phone-body text-sm focus-visible:-outline-offset-2 ${active ? 'bg-[var(--dr-aqua)]/15 font-semibold text-[var(--dr-ink-on-wash)]' : 'text-ink'}`}
          >
            <span className="min-w-0">{option.label}</span>
            {active && <Check className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
