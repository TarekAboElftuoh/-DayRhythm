import React, { useMemo, useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { DynamicHabitAnchor } from '../../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS, getHabitAnchorWindow, mapMinutesToHabitAnchor } from '../../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { haptic } from '../../../services/hapticBridge';
import type { DashboardController } from '../useDashboardController';
import { FluentEmoji } from '../../FluentEmoji';

const V = 320;
const C = V / 2;
const R_IN = 94;
const R_OUT = 120;
const R_ICON = 107;
const R_HUB = 84;
const R_HANDLE = 127;
const SNAP = 5;
const DUR_MIN = 5;
const DUR_MAX = 180;
const TINTS: Record<string, string> = {
  'after-fajr': '#818cf8',
  'sunrise-light': '#fb923c',
  duha: '#facc15',
  'after-dhuhr': '#34d399',
  'after-asr': '#38bdf8',
  'pre-maghrib': '#f472b6',
  'after-maghrib': '#c084fc',
  'after-isha': '#6366f1',
};
const HOUR_LABELS: Array<{ h: number; t: string }> = [
  { h: 0, t: '12ص' }, { h: 6, t: '6ص' }, { h: 12, t: '12م' }, { h: 18, t: '6م' },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const to24 = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const parseMin = (t: string): number | null => {
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  return m ? (Number(m[1]) * 60 + Number(m[2])) % 1440 : null;
};
const pt = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
};
const arcPath = (d0: number, d1: number) => {
  const a = pt(R_OUT, d0), b = pt(R_OUT, d1), c = pt(R_IN, d1), e = pt(R_IN, d0);
  const large = d1 - d0 > 180 ? 1 : 0;
  return `M${a.x} ${a.y}A${R_OUT} ${R_OUT} 0 ${large} 1 ${b.x} ${b.y}L${c.x} ${c.y}A${R_IN} ${R_IN} 0 ${large} 0 ${e.x} ${e.y}Z`;
};

type Sector = { key: DynamicHabitAnchor; start: number; end: number; rep: number };

type RadialDialProps = Pick<
  DashboardController,
  'habitAnchor' | 'setHabitAnchor' | 'habitDurationMin' | 'setHabitDurationMin' | 'habitFixedTime24' | 'setHabitFixedTime24' | 'prayers' | 'dailyRhythmPlan' | 'lifeProfile'
>;

/** Unified 24h smart clock: drag the handle (5-min snap) → anchor derives from time; tap a period → snaps to its time. */
export const HabitRadialDial: React.FC<RadialDialProps> = ({
  habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitFixedTime24, setHabitFixedTime24, prayers, dailyRhythmPlan, lifeProfile,
}) => {
  const dialRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ sx: number; sy: number; moved: boolean; tapOk: boolean } | null>(null);
  const lastMin = useRef(-1);

  const sectors = useMemo<Sector[]>(() => {
    const runs = new Map<DynamicHabitAnchor, { start: number; end: number }>();
    for (let m = 0; m < 1440; m += SNAP) {
      const k = mapMinutesToHabitAnchor(m, prayers, dailyRhythmPlan);
      const r = runs.get(k);
      if (r) r.end = m + SNAP;
      else runs.set(k, { start: m, end: m + SNAP });
    }
    return [...runs.entries()].map(([key, { start, end }]) => {
      const ideal = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile)?.ideal ?? start;
      const rep = clamp(Math.round(ideal / SNAP) * SNAP, start, end - SNAP);
      return { key, start, end, rep };
    });
  }, [prayers, dailyRhythmPlan, lifeProfile]);

  const anyFree = habitAnchor === 'any-free-slot';
  const fixedMin = parseMin(habitFixedTime24);
  const repOfAnchor = sectors.find((s) => s.key === habitAnchor)?.rep ?? 8 * 60;
  const curMin = fixedMin ?? repOfAnchor;
  const activeKey = anyFree ? null : mapMinutesToHabitAnchor(curMin, prayers, dailyRhythmPlan);
  const activeMeta = activeKey ? DYNAMIC_HABIT_ANCHOR_LABELS[activeKey] : DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'];

  const setTime = (min: number) => {
    const m = ((Math.round(min / SNAP) * SNAP) % 1440 + 1440) % 1440;
    if (m === lastMin.current && !anyFree) return;
    lastMin.current = m;
    setHabitFixedTime24(to24(m));
    setHabitAnchor(mapMinutesToHabitAnchor(m, prayers, dailyRhythmPlan));
    haptic('tick');
  };
  const snapSector = (s: Sector) => {
    lastMin.current = s.rep;
    setHabitFixedTime24(to24(s.rep));
    setHabitAnchor(s.key);
    haptic('tick');
  };

  const polar = (cx: number, cy: number) => {
    const r = dialRef.current!.getBoundingClientRect();
    const px = ((cx - r.left) / r.width) * V - C;
    const py = ((cy - r.top) / r.height) * V - C;
    const deg = ((Math.atan2(px, -py) * 180) / Math.PI + 360) % 360;
    return { radius: Math.hypot(px, py), min: deg * 4 };
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = polar(e.clientX, e.clientY);
    if (p.radius < R_HUB) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const gap = Math.abs(p.min - curMin);
    const nearHandle = !anyFree && Math.min(gap, 1440 - gap) < 60;
    drag.current = { sx: e.clientX, sy: e.clientY, moved: false, tapOk: p.radius >= R_IN && p.radius <= R_OUT && !nearHandle };
    if (!drag.current.tapOk) setTime(p.min);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 5) return;
    g.moved = true;
    setTime(polar(e.clientX, e.clientY).min);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    drag.current = null;
    if (!g || g.moved || !g.tapOk) return;
    const k = mapMinutesToHabitAnchor(Math.floor(polar(e.clientX, e.clientY).min / SNAP) * SNAP, prayers, dailyRhythmPlan);
    const s = sectors.find((x) => x.key === k);
    if (s) snapSector(s);
  };

  const stepDur = (delta: number) => {
    const next = clamp(habitDurationMin + delta, DUR_MIN, DUR_MAX);
    if (next !== habitDurationMin) {
      setHabitDurationMin(next);
      haptic('tick');
    }
  };

  const hdeg = curMin / 4;
  const hp = pt(R_HANDLE, hdeg);
  const hl = pt(R_HUB, hdeg);
  const pct = (v: number) => `${(v / V) * 100}%`;

  return (
    <div className="flex flex-col items-center gap-2" dir="rtl">
      <div
        ref={dialRef}
        className="relative w-full max-w-[300px] aspect-square select-none bg-black"
        style={{ touchAction: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; }}
        role="slider"
        aria-label="وقت العادة"
        aria-valuemin={0}
        aria-valuemax={1435}
        aria-valuenow={curMin}
        aria-valuetext={formatTime24To12h(to24(curMin), 'ar')}
      >
        <svg viewBox={`0 0 ${V} ${V}`} className="absolute inset-0 w-full h-full" aria-hidden>
          <circle cx={C} cy={C} r={R_HANDLE} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <g opacity={anyFree ? 0.35 : 1}>
            {sectors.map((s) => {
              const on = s.key === activeKey;
              const tint = TINTS[s.key] ?? '#94a3b8';
              return (
                <path
                  key={s.key}
                  d={arcPath(s.start / 4 + 0.6, s.end / 4 - 0.6)}
                  fill={tint}
                  fillOpacity={on ? 0.38 : 0.13}
                  stroke={tint}
                  strokeOpacity={on ? 0.95 : 0.3}
                  strokeWidth={on ? 1.5 : 0.75}
                />
              );
            })}
          </g>
          {Array.from({ length: 24 }, (_, h) => {
            const a = pt(h % 6 === 0 ? 133 : 137, h * 15), b = pt(142, h * 15);
            return <line key={h} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(255,255,255,0.4)" strokeWidth={h % 6 === 0 ? 1.5 : 1} />;
          })}
          {HOUR_LABELS.map(({ h, t }) => {
            const p = pt(151, h * 15);
            return (
              <text key={h} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="#a1a1aa">{t}</text>
            );
          })}
          <g opacity={anyFree ? 0.3 : 1}>
            <line x1={hl.x} y1={hl.y} x2={hp.x} y2={hp.y} stroke="var(--dr-aqua)" strokeOpacity="0.45" strokeWidth="1.5" />
            <circle cx={hp.x} cy={hp.y} r="9" fill="var(--dr-aqua)" stroke="#000" strokeWidth="2.5" />
          </g>
        </svg>

        {sectors.map((s) => {
          const mid = pt(R_ICON, (s.start + s.end) / 8);
          const meta = DYNAMIC_HABIT_ANCHOR_LABELS[s.key];
          return (
            <button
              key={s.key}
              type="button"
              aria-label={meta.labelAr}
              aria-pressed={s.key === activeKey}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => snapSector(s)}
              className="absolute flex items-center justify-center rounded-full cursor-pointer -translate-x-1/2 -translate-y-1/2"
              style={{ left: pct(mid.x), top: pct(mid.y), width: '9%', height: '9%', opacity: anyFree ? 0.4 : 1 }}
            >
              <FluentEmoji emoji={meta.emoji} size={16} />
            </button>
          );
        })}

        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black border border-white/10 flex flex-col items-center justify-center gap-1"
          style={{ width: pct(R_HUB * 2), height: pct(R_HUB * 2) }}
        >
          <span className={`font-mono-tabular text-xl font-bold ${anyFree ? 'text-zinc-500' : 'text-[var(--dr-aqua)]'}`} aria-live="polite">
            {anyFree ? '— : —' : formatTime24To12h(to24(curMin), 'ar')}
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border"
            style={{ borderColor: `${activeKey ? TINTS[activeKey] : '#52525b'}66`, color: activeKey ? TINTS[activeKey] : '#a1a1aa' }}
          >
            <FluentEmoji emoji={activeMeta.emoji} size={12} />
            {activeMeta.labelAr}
          </span>
          <div className="flex items-center gap-1.5" role="group" aria-label="المدة">
            <button type="button" aria-label="أقل" onClick={() => stepDur(-DUR_MIN)} className="w-6 h-6 rounded-full border border-white/15 text-zinc-300 flex items-center justify-center cursor-pointer hover:bg-white/10">
              <Minus className="w-3 h-3" />
            </button>
            <span className="font-mono-tabular text-xs font-bold text-white min-w-[34px] text-center">{habitDurationMin}د</span>
            <button type="button" aria-label="أكثر" onClick={() => stepDur(DUR_MIN)} className="w-6 h-6 rounded-full border border-white/15 text-zinc-300 flex items-center justify-center cursor-pointer hover:bg-white/10">
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      <button
        type="button"
        aria-pressed={anyFree}
        onClick={() => {
          setHabitAnchor('any-free-slot');
          setHabitFixedTime24('');
          lastMin.current = -1;
          haptic('tick');
        }}
        className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border text-xs font-bold cursor-pointer transition-colors ${
          anyFree ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-white/10 bg-black text-zinc-400 hover:text-white'
        }`}
      >
        <FluentEmoji emoji={DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].emoji} size={14} />
        {DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].labelAr}
      </button>
    </div>
  );
};
