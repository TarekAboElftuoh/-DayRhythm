import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage } from '../../types/dayrhythm';

const SCALE_TICKS =
  '[background:repeating-linear-gradient(90deg,var(--dr-hairline)_0_1px,transparent_1px_8px)] [mask-image:linear-gradient(90deg,transparent,#000_25%,#000_75%,transparent)]';

export function DesktopClock({ nowMinutes, language }: {
  nowMinutes: number;
  language: AppLanguage;
}) {
  const reducedMotion = useReducedMotion();
  const totalMin = ((Math.floor(nowMinutes) % 1440) + 1440) % 1440;
  const isoTime = `${String(Math.floor(totalMin / 60)).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
  const time = formatMinutes12h(Math.floor(nowMinutes), language);
  const [digits, period] = time.split(' ');
  const ar = language === 'ar';
  const colonAt = digits.indexOf(':');

  return (
    <div data-desktop-clock="" dir={ar ? 'rtl' : 'ltr'}
      className="glass-card relative w-fit shrink-0 overflow-hidden rounded-2xl border px-6 pb-3.5 pt-4"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-[linear-gradient(90deg,transparent,var(--glass-peak),transparent)]"
      />
      <div dir="ltr" className="flex items-baseline justify-center gap-3">
        <time dateTime={isoTime} className="sr-only">{time}</time>
        <bdi dir="ltr" data-clock="" aria-hidden="true" className="font-digits inline-flex items-baseline leading-none tabular-nums">
          {Array.from(digits, (digit, slot) => {
            const isColon = digit === ':';
            const tone = isColon
              ? 'mx-1 -translate-y-0.5 text-[30px] font-extralight text-[var(--text-muted)]'
              : slot < colonAt
                ? 'text-[46px] font-semibold text-ink'
                : 'text-[34px] font-light text-[var(--text-primary)]';
            return (
              <span key={slot} className={`grid ${tone}`}>
                {isColon || reducedMotion ? digit : (
                  <AnimatePresence initial={false}>
                    <m.span key={digit} className="[grid-area:1/1]"
                      initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: 'easeOut' }}
                    >
                      {digit}
                    </m.span>
                  </AnimatePresence>
                )}
              </span>
            );
          })}
        </bdi>
        <span aria-hidden="true" className="rounded-md border border-[var(--dr-hairline)] px-1.5 py-1 text-[11px] font-semibold leading-none text-[var(--text-muted)]">
          {period}
        </span>
      </div>
      <span aria-hidden="true" className="relative mx-auto mt-3 block h-2 w-4/5">
        <span className={`absolute inset-0 ${SCALE_TICKS}`} />
        <span className="absolute inset-y-0 start-1/2 w-px -translate-x-1/2 bg-[var(--dr-aqua)] opacity-70" />
      </span>
    </div>
  );
}
