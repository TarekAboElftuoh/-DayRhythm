import { RangeScrub } from './scrub/RangeScrub';
import { GlassCounter } from './GlassCounter';

export interface GlassSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  /** The number only (Western digits, may include `%`); words go in `unit`. */
  format?: (value: number) => string;
  unit?: string;
  showCounter?: boolean;
  disabled?: boolean;
  rtl?: boolean;
  className?: string;
}

/** Labelled range row over the shared scrub track. */
export function GlassSlider({
  label, value, min, max, step = 1, onChange, format = String, unit, showCounter = false,
  disabled = false, rtl = true, className = '',
}: GlassSliderProps) {
  const text = format(value);
  return (
    <div className={`min-w-0 space-y-1 ${disabled ? 'opacity-45' : ''} ${className}`.trim()}>
      <div className="flex min-h-6 items-center justify-between gap-2 dr-phone-meta text-xs">
        <span className="min-w-0 text-ink">{label}</span>
        <span className="flex shrink-0 items-center gap-1 font-bold text-[var(--dr-aqua)]">
          {showCounter ? <GlassCounter text={text} /> : <bdi dir="ltr" className="font-mono-tabular">{text}</bdi>}
          {unit && <span>{unit}</span>}
        </span>
      </div>
      <div inert={disabled} aria-disabled={disabled || undefined}>
        <RangeScrub
          value={value}
          min={min}
          max={max}
          step={step}
          rtl={rtl}
          onChange={onChange}
          label={label}
          valueText={unit ? `${text} ${unit}` : text}
        />
      </div>
    </div>
  );
}
