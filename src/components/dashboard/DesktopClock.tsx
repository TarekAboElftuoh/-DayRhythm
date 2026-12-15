import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage } from '../../types/dayrhythm';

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

  return (
    <div data-desktop-clock="" dir={ar ? 'rtl' : 'ltr'}
      className="glass-card w-fit shrink-0 rounded-2xl border px-5 py-3"
    >
      <div dir="ltr" className="flex items-baseline justify-center gap-2">
        <time dateTime={isoTime} className="sr-only">{time}</time>
        <bdi dir="ltr" data-clock="" aria-hidden="true" className="inline-flex text-[40px] font-medium leading-none text-ink">
          {Array.from(digits, (digit, slot) => (
            <span key={slot} className="grid">
              {digit === ':' || reducedMotion ? digit : (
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
          ))}
        </bdi>
        <span aria-hidden="true" className="text-sm font-medium text-[var(--text-muted)]">{period}</span>
      </div>
    </div>
  );
}
