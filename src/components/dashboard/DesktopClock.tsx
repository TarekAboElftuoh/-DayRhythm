import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { Clock, Sunrise, Sunset } from 'lucide-react';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, PrayerTimeItem } from '../../types/dayrhythm';

export function DesktopClock({ nowMinutes, prayers, language }: {
  nowMinutes: number;
  prayers: readonly PrayerTimeItem[];
  language: AppLanguage;
}) {
  const reducedMotion = useReducedMotion();
  const totalMin = ((Math.floor(nowMinutes) % 1440) + 1440) % 1440;
  const isoTime = `${String(Math.floor(totalMin / 60)).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
  const time = formatMinutes12h(Math.floor(nowMinutes), language);
  const [digits, period] = time.split(' ');
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes;
  const beforeSunrise = sunrise !== undefined && nowMinutes < sunrise;
  const solarMinute = beforeSunrise ? sunrise : maghrib;
  const Icon = solarMinute === undefined ? Clock : beforeSunrise ? Sunrise : Sunset;
  const ar = language === 'ar';
  const caption = solarMinute === undefined ? (ar ? 'التوقيت المحلي' : 'Local time')
    : beforeSunrise ? (ar ? 'شروق اليوم' : 'Sunrise today') : (ar ? 'غروب اليوم' : 'Sunset today');

  return (
    <div data-desktop-clock="" dir={ar ? 'rtl' : 'ltr'}
      className="glass-card w-fit shrink-0 rounded-2xl border px-4 py-2"
    >
      <div dir="ltr" className="flex items-baseline justify-center gap-2">
        <time dateTime={isoTime} className="sr-only">{time}</time>
        <bdi dir="ltr" data-clock="" aria-hidden="true" className="inline-flex text-[32px] font-medium leading-tight text-ink">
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
        <span aria-hidden="true" className="text-xs font-medium text-[var(--text-muted)]">{period}</span>
      </div>
      <div className="mt-1 flex items-center justify-center gap-2 border-t border-hairline pt-1 text-xs text-[var(--text-muted)]">
        <Icon size={16} strokeWidth={1.5} className="text-[var(--dr-aqua)]" aria-hidden="true" />
        <span>{caption}</span>
        {solarMinute !== undefined && <bdi dir="ltr">{formatMinutes12h(solarMinute, language)}</bdi>}
      </div>
    </div>
  );
}
