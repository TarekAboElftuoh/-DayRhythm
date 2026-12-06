import { useId, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import {
  enableHardwareChargeLimit, getHardwareChargeLimitResult,
  requestHardwareChargeLimit, subscribeHardwareChargeLimit,
} from '../services/androidHardwareChargeLimit';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { haptic } from '../services/hapticBridge';
import './ChargeLimitControl.css';

const limits = [80, 85, 90, 95, 100];
const surface = 'border border-[rgba(255,255,255,0.15)] bg-[rgb(24_24_27)] text-[#f4f4f5]';
const button = `${surface} min-h-[44px] min-w-[44px] rounded-xl text-xs font-bold cursor-pointer hover:border-[rgba(255,255,255,0.4)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)]`;

type LimitConfirmation = { percent: number; sequence: number };

export function ChargeLimitControl({ value, onChange }: {
  value: number;
  onChange: (pct: number) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState<LimitConfirmation>();
  const confirmationId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const hardware = useSyncExternalStore(subscribeHardwareChargeLimit, getHardwareChargeLimitResult, () => null);
  const android = Boolean(getAndroidBridge());
  const currentHardware = hardware?.percent === value ? hardware : null;
  const mode = currentHardware?.status === 'applied' ? 'نظام' : android ? 'تنبيه' : 'مزامنة';
  const setupNeeded = currentHardware?.status === 'shizuku_not_running'
    || currentHardware?.status === 'shizuku_permission_required';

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
          else requestHardwareChargeLimit(pct, true);
          setConfirmation((prev) => ({ percent: pct, sequence: (prev?.sequence ?? 0) + 1 }));
          if (android) haptic('tick');
        }}
      />
      <div className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-400">
        <span role="status">
          <span key={`${value}:${mode}`} className="charge-limit-status inline-block">
            حد الشحن <bdi dir="ltr">{value}%</bdi> · {mode}
          </span>
        </span>
        {android && limits.includes(value) && (setupNeeded || currentHardware?.status === 'failed') && (
          <button type="button" className={`${button} px-3`} title={currentHardware?.reason}
            onClick={() => enableHardwareChargeLimit(value)}>
            {setupNeeded ? 'تفعيل Shizuku' : 'تطبيق حد النظام'}
          </button>
        )}
      </div>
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
      <div role="group" aria-label="حد شحن الهاتف" className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-2">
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
            className={`${button} relative px-1 font-mono-tabular aria-pressed:border-[#7FFFD4] aria-pressed:bg-[#7FFFD4] aria-pressed:text-[#18181B]`}
          >
            {value === pct && confirmation?.percent === pct && (
              <span key={confirmation.sequence} aria-hidden="true" className="charge-limit-confirmation pointer-events-none absolute inset-0 rounded-[inherit]" />
            )}
            <bdi dir="ltr">{pct}%</bdi>
          </button>
        ))}
      </div>
      {confirming && (
        <div
          id={confirmationId}
          role="group"
          aria-label="تأكيد حد الشحن"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              closeConfirmation();
            }
          }}
          className={`${surface} space-y-2 rounded-xl p-3`}
        >
          <p className="text-sm">هل أنت متأكد أنك تريد الشحن حتى <bdi dir="ltr">100%</bdi>؟</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className={`${button} px-3`} onClick={closeConfirmation}>إلغاء</button>
            <button type="button" className={`${button} px-3`} onClick={() => {
              closeConfirmation();
              onChange(100);
            }}><span className="text-[rgb(127_255_212)]">تأكيد</span></button>
          </div>
        </div>
      )}
    </>
  );
}
