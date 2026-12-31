import { useId, useRef, useState, type RefObject } from 'react';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { CHOICE_ON } from './ui/choiceStyles';
import { Reveal } from './ui/Reveal';
import { SEGMENT_TRACK } from './ui/SegmentButton';
import { haptic } from '../services/hapticBridge';
import './ChargeLimitControl.css';

const limits = [80, 85, 90, 95, 100];
const surface = 'border border-ink/15 sun:border-hairline bg-[var(--bg-surface)] text-ink';
const button = `${surface} min-h-[44px] min-w-[44px] rounded-xl text-xs font-bold dr-press cursor-pointer hover:border-ink/40 sun:hover:border-[var(--sun-hairline-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dr-aqua)]`;

type LimitConfirmation = { percent: number; sequence: number };

export function ChargeLimitControl({ value, onChange }: {
  value: number;
  onChange: (pct: number) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState<LimitConfirmation>();
  const confirmationId = useId();
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <div dir="rtl" className="space-y-2">
      <ChargeLimitButtons
        value={value}
        confirming={confirming}
        confirmation={confirmation}
        setConfirming={setConfirming}
        confirmationId={confirmationId}
        trigger={trigger}
        onChange={(pct) => {
          if (pct !== value) onChange(pct);
          setConfirmation((prev) => ({ percent: pct, sequence: (prev?.sequence ?? 0) + 1 }));
          if (getAndroidBridge()) haptic('tick');
        }}
      />
      <p role="status" className="text-[13px] text-[var(--dr-ink-soft)]">
        <span key={value} className="charge-limit-status inline-block">
          تنبيه الشحن عند <bdi dir="ltr">{value}%</bdi>
        </span>
      </p>
    </div>
  );
}

export function ChargeLimitButtons({ value, confirming, confirmation, setConfirming, confirmationId, trigger, onChange }: {
  value: number;
  confirming: boolean;
  confirmation?: LimitConfirmation;
  setConfirming: (open: boolean) => void;
  confirmationId: string;
  trigger: RefObject<HTMLButtonElement | null>;
  onChange: (pct: number) => void;
}) {

  const closeConfirmation = () => {
    setConfirming(false);
    trigger.current?.focus();
  };

  return (
    <>
      <div role="group" aria-label="حد تنبيه شحن الهاتف" className={SEGMENT_TRACK}>
        {limits.map((pct) => (
          <button
            key={pct}
            ref={pct === 100 ? trigger : undefined}
            type="button"
            aria-pressed={value === pct}
            aria-expanded={pct === 100 ? confirming : undefined}
            aria-controls={pct === 100 && confirming ? confirmationId : undefined}
            onClick={() => {
              if (pct === 100) {
                setConfirming(true);
              } else {
                setConfirming(false);
                onChange(pct);
              }
            }}
            className={`dr-press relative min-h-11 min-w-11 flex-1 basis-0 cursor-pointer rounded-xl border px-1 font-mono-tabular text-[13px] focus-visible:-outline-offset-2 ${
              value === pct ? CHOICE_ON : 'border-transparent font-medium text-[var(--text-muted)] hover:text-ink'
            }`}
          >
            {value === pct && confirmation?.percent === pct && (
              <span key={confirmation.sequence} aria-hidden="true" className="charge-limit-confirmation pointer-events-none absolute inset-0 rounded-[inherit]" />
            )}
            <bdi dir="ltr">{pct}%</bdi>
          </button>
        ))}
      </div>
      <Reveal show={confirming} className="mb-0">
        <div className="pb-2">
        <div
          id={confirmationId}
          role="group"
          aria-label="تأكيد حد تنبيه الشحن"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              closeConfirmation();
            }
          }}
          className={`${surface} space-y-2 rounded-xl p-3`}
        >
          <p className="text-sm">هل تريد ضبط تنبيه الشحن عند <bdi dir="ltr">100%</bdi>؟</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className={`${button} px-3`} onClick={closeConfirmation}>إلغاء</button>
            <button type="button" className={`${button} px-3`} onClick={() => {
              closeConfirmation();
              onChange(100);
            }}><span className="text-[var(--dr-aqua)]">تأكيد</span></button>
          </div>
        </div>
        </div>
      </Reveal>
    </>
  );
}
