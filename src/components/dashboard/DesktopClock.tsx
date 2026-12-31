import { useMemo, useState, type PointerEvent } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { resolveSolarMinutes } from '../../app/autoSunThemeStore';
import { formatDurationUi, useTr } from '../../engines/i18nLive';
import { formatMinutes12h } from '../../engines/prayerEngine';
import type { AppLanguage, PrayerTimeItem } from '../../types/dayrhythm';
import { TimeText } from '../ui/TimeText';
import { buildHorizon, CLOCK_W, nearestMark, type PrayerMarkId } from './horizonClock';
import { HorizonArtwork } from './HorizonArtwork';

const wrap = (min: number) => ((min % 1440) + 1440) % 1440;

/** The desktop clock drawn as today's sky: sun by day, moon by night, the prayers on one curve. */
export function DesktopClock({ nowMinutes, language, prayers, hijriDay, isFriday }: {
  nowMinutes: number;
  language: AppLanguage;
  prayers: readonly PrayerTimeItem[];
  hijriDay: number;
  isFriday: boolean;
}) {
  const tr = useTr();
  const reducedMotion = useReducedMotion();
  const [hotId, setHotId] = useState<PrayerMarkId | null>(null);
  const ar = language === 'ar';
  const nowMin = wrap(Math.floor(nowMinutes));
  const { sunriseMin, maghribMin } = resolveSolarMinutes(prayers);
  const model = useMemo(
    () => buildHorizon({ nowMin, sunriseMin, maghribMin, prayers, ltr: !ar }),
    [ar, maghribMin, nowMin, prayers, sunriseMin]
  );
  const [digits, period] = formatMinutes12h(nowMin, language).split(' ');
  const label = (min: number) => formatMinutes12h(min, language);
  const nameOf = (id: PrayerMarkId) => {
    if (id === 'dhuhr' && isFriday) return tr('الجمعة', 'Jumuah');
    const prayer = prayers.find((p) => p.id === id);
    return prayer ? tr(prayer.nameAr, prayer.nameEn) : '';
  };
  // A pointed mark can leave the drawing when day turns to night.
  const hot = model.marks.find((mark) => mark.id === hotId);
  const nextName = nameOf(model.next.id);
  const solar = model.night
    ? [[tr('غروب', 'Sunset'), maghribMin], [tr('شروق', 'Sunrise'), sunriseMin]] as const
    : [[tr('شروق', 'Sunrise'), sunriseMin], [tr('غروب', 'Sunset'), maghribMin]] as const;

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHotId(nearestMark(model.marks, ((e.clientX - box.left) / box.width) * CLOCK_W)?.id ?? null);
  };

  return (
    <div
      data-desktop-clock="" dir={ar ? 'rtl' : 'ltr'} role="img" tabIndex={0}
      aria-label={`${label(nowMin)}${nextName ? tr(`، الصلاة القادمة ${nextName} ${label(model.next.minute)}`, `, next prayer ${nextName} ${label(model.next.minute)}`) : ''}`}
      onPointerMove={point} onPointerLeave={() => setHotId(null)}
      onFocus={() => setHotId(model.next.id)} onBlur={() => setHotId(null)}
      className="dr-sky-backing relative h-24 w-[276px] shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dr-aqua)]"
    >
      <HorizonArtwork model={model} hijriDay={hijriDay} hotId={hot?.id ?? null} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-7 flex justify-center">
        <bdi dir="ltr" data-clock="" className="inline-flex text-[27px] font-semibold leading-[34px] tabular-nums text-ink">
          {Array.from(digits, (digit, slot) => (
            <span key={slot} className={`grid ${digit === ':' ? 'mx-px text-[var(--dr-aqua)]' : ''}`}>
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
        <span className={`absolute bottom-0.5 text-[13px] leading-[18px] text-[var(--text-muted)] ${ar ? 'right-[183px]' : 'left-[183px]'}`}>{period}</span>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[76px] grid h-5 justify-items-center whitespace-nowrap text-xs leading-5 text-[var(--text-muted)]">
        <AnimatePresence initial={false}>
          <m.p
            key={hot?.id ?? 'solar'} className="[grid-area:1/1] flex gap-3.5"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.14, ease: 'easeOut' }}
          >
            {hot ? (
              <span className="text-ink">
                <strong className="font-semibold">{nameOf(hot.id)}</strong> <TimeText value={label(hot.minute)} />
                {' · '}
                {hot.state === 'past' ? tr('منذ', 'since') : tr('بعد', 'in')}{' '}
                <bdi>{formatDurationUi(wrap(hot.state === 'past' ? nowMin - hot.minute : hot.minute - nowMin))}</bdi>
              </span>
            ) : solar.map(([name, min]) => <span key={name}>{name} <TimeText value={label(min)} /></span>)}
          </m.p>
        </AnimatePresence>
      </div>
    </div>
  );
}
