import { useCallback, useId, useRef, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { m } from 'framer-motion';
import { X } from 'lucide-react';
import { useTr } from '../../engines/i18nLive';

export interface GlassInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'size'> {
  value: string;
  onValueChange: (next: string) => void;
  /** Logical slots: `start` is the right side in RTL. */
  start?: ReactNode;
  end?: ReactNode;
  clearable?: boolean;
  error?: string;
  ref?: Ref<HTMLInputElement>;
}

const SHAKE = [0, -6, 6, -3, 0];

/** 48px text field. 16px type on phones so Android never zooms on focus. */
export function GlassInput(
  { value, onValueChange, start, end, clearable = false, error, type = 'text', className = '', ref, ...rest }: GlassInputProps,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  const tr = useTr();
  const setRefs = useCallback((node: HTMLInputElement | null) => {
    inputRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) ref.current = node;
  }, [ref]);
  const errorId = useId();
  const showClear = clearable && value !== '' && !rest.disabled && !rest.readOnly;

  return (
    <div className="min-w-0 space-y-1">
      <m.div
        initial={false}
        animate={{ x: error ? SHAKE : 0 }}
        transition={{ duration: 0.28 }}
        data-invalid={Boolean(error)}
        className={`glass-input dr-rim flex min-h-12 max-sm:min-h-[48px] items-center gap-1 rounded-xl border px-1 ${className}`.trim()}
      >
        {start && <span className="flex shrink-0 items-center">{start}</span>}
        <input
          ref={setRefs}
          type={type}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 flex-1 self-stretch bg-transparent px-2 dr-phone-body text-base text-ink placeholder:text-[var(--text-muted)] focus:outline-none disabled:opacity-45 sm:text-sm"
          {...rest}
        />
        {showClear && (
          <button
            type="button"
            aria-label={tr('مسح', 'Clear')}
            // Keeps focus in the field, so the soft keyboard stays open.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => { onValueChange(''); inputRef.current?.focus(); }}
            className="dr-press flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--text-muted)]"
          >
            <X className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
        {end && <span className="flex shrink-0 items-center">{end}</span>}
      </m.div>
      {error && <p id={errorId} role="alert" className="dr-phone-meta text-xs text-[var(--dr-danger-ink)]">{error}</p>}
    </div>
  );
}
