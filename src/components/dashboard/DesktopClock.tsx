import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage } from '../../types/dayrhythm';

const BEZEL_TICKS =
  '[background:repeating-linear-gradient(90deg,var(--dr-hairline)_0_1px,transparent_1px_7px)] [mask-image:linear-gradient(90deg,transparent,#000_30%,#000_70%,transparent)]';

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
      <span aria-hidden="true" className={`pointer-events-none absolute inset-x-5 top-1.5 h-1.5 ${BEZEL_TICKS}`} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-[linear-gradient(90deg,transparent,var(--glass-peak),transparent)]"
      />
      <div dir="ltr" className="flex items-baseline justify-center gap-2.5">
        <time dateTime={isoTime} className="sr-only">{time}</time>
        <bdi dir="ltr" data-clock="" aria-hidden="true" className="font-digits inline-flex items-baseline leading-none tabular-nums">
          {Array.from(digits, (digit, slot) => {
            const isColon = digit === ':';
            const tone = isColon
              ? 'mx-px text-[32px] font-light text-[var(--dr-aqua)] motion-safe:animate-pulse'
              : slot < colonAt
                ? 'text-[42px] font-semibold text-ink'
                : 'text-[42px] font-light text-[var(--text-primary)]';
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
        <span aria-hidden="true" className="text-[11px] font-semibold leading-none tracking-[0.14em] text-[var(--text-muted)]">
          {period}
        </span>
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none mx-auto mt-2.5 block h-px w-3/4 bg-[linear-gradient(90deg,transparent,var(--dr-aqua),transparent)] opacity-55"
      />
    </div>
  );
}
