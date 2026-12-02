import React, { useMemo, useRef } from 'react';
import type { DynamicHabitAnchor } from '../../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS, getHabitAnchorWindow, mapMinutesToHabitAnchor } from '../../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { getDialMagnetMin } from '../../../engines/rhythm/sunAnchors';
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
const MAGNET = 15;
const CONFLICT = '#f59e0b';
const MAGNET_KEYS: DynamicHabitAnchor[] = ['after-wake', 'after-fajr', 'after-dhuhr', 'after-asr', 'after-maghrib', 'after-isha', 'before-sleep', 'sun-morning', 'sun-noon', 'sun-evening', 'sun-morning-end', 'sun-noon-end', 'sun-evening-end'];
const SUN_KEYS: ReadonlyArray<DynamicHabitAnchor> = ['sun-morning', 'sun-noon', 'sun-evening', 'sun-morning-end', 'sun-noon-end', 'sun-evening-end'];
const SUN_PAIRS: ReadonlyArray<readonly [DynamicHabitAnchor, DynamicHabitAnchor]> = [
  ['sun-morning', 'sun-morning-end'], ['sun-noon', 'sun-noon-end'], ['sun-evening', 'sun-evening-end'],
];
const SUN_START_LABEL: Partial<Record<DynamicHabitAnchor, string>> = {
  'sun-morning': 'بداية أشعة الصباح',
  'sun-noon': 'بداية شمس الظهيرة',
  'sun-evening': 'بداية أشعة الغروب',
};
const SUN_ARC_R = R_OUT + 4;
const sunArc = (m0: number, m1: number) => {
  const a = pt(SUN_ARC_R, m0 / 4), b = pt(SUN_ARC_R, m1 / 4);
  return `M${a.x} ${a.y}A${SUN_ARC_R} ${SUN_ARC_R} 0 ${m1 - m0 > 720 ? 1 : 0} 1 ${b.x} ${b.y}`;
};
const TINTS: Record<string, string> = {
  'after-wake': '#fbbf24',
  'before-sleep': '#8b5cf6',
  'after-fajr': '#818cf8',
  'sunrise-light': '#fb923c',
  duha: '#facc15',
  'after-dhuhr': '#34d399',
  'after-asr': '#38bdf8',
  'pre-maghrib': '#f472b6',
  'after-maghrib': '#c084fc',
  'after-isha': '#6366f1',
  'sun-morning': '#fde047',
  'sun-noon': '#fbbf24',
  'sun-evening': '#fb923c',
  'sun-morning-end': '#fde047',
  'sun-noon-end': '#fbbf24',
  'sun-evening-end': '#fb923c',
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

type Magnet = { key: DynamicHabitAnchor; min: number };
type HabitConflictInfo = { hasConflict: boolean; suggestedTime24: string | null; suggestedTime12Ar: string | null };

type Sector = { key: DynamicHabitAnchor; start: number; end: number; rep: number };

type RadialDialProps = Pick<
  DashboardController,
  'habitAnchor' | 'setHabitAnchor' | 'habitDurationMin' | 'setHabitDurationMin' | 'habitFixedTime24' | 'setHabitFixedTime24' | 'prayers' | 'dailyRhythmPlan' | 'lifeProfile' | 'habitConflict' | 'sunlightSessions'
>;

/** Unified 24h smart clock: drag the handle (5-min snap) → anchor derives from time; tap a period → snaps to its time. */
export const HabitRadialDial: React.FC<RadialDialProps> = ({
  habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin, habitFixedTime24, setHabitFixedTime24, prayers, dailyRhythmPlan, lifeProfile, habitConflict, sunlightSessions,
}) => {
  const dialRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ sx: number; sy: number; moved: boolean; tapOk: boolean } | null>(null);
  const lastId = useRef('');
  const durDrag = useRef<{ x: number; y: number; v: number } | null>(null);
  const conflict = habitConflict as HabitConflictInfo;

  const magnets = useMemo<Magnet[]>(() => MAGNET_KEYS.flatMap((key) => {
    const w = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions);
    return w ? [{ key, min: ((Math.round(getDialMagnetMin(key, w.ideal)) % 1440) + 1440) % 1440 }] : [];
  }), [prayers, dailyRhythmPlan, lifeProfile, sunlightSessions]);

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
  const bound = !anyFree && fixedMin === null ? magnets.find((m) => m.key === habitAnchor) ?? null : null;
  const curMin = fixedMin ?? bound?.min ?? repOfAnchor;
  const activeKey = anyFree ? null : bound ? bound.key : mapMinutesToHabitAnchor(curMin, prayers, dailyRhythmPlan);
  const activeMeta = activeKey ? DYNAMIC_HABIT_ANCHOR_LABELS[activeKey] : DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'];

  const setTime = (raw: number) => {
    const wrapped = ((raw % 1440) + 1440) % 1440;
    let mag: Magnet | null = null;
    let best = MAGNET + 1;
    for (const m of magnets) {
      const d = Math.abs(wrapped - m.min);
      const dist = Math.min(d, 1440 - d);
      if (dist <= MAGNET && dist < best) { best = dist; mag = m; }
    }
    const t = ((Math.round(wrapped / SNAP) * SNAP) % 1440 + 1440) % 1440;
    const id = mag ? `m:${mag.key}` : `t:${t}`;
    if (id === lastId.current && !anyFree) return;
    lastId.current = id;
    if (mag) {
      setHabitFixedTime24('');
      setHabitAnchor(mag.key);
      haptic('click');
    } else {
      setHabitFixedTime24(to24(t));
      setHabitAnchor(mapMinutesToHabitAnchor(t, prayers, dailyRhythmPlan));
      haptic('tick');
    }
  };
  const snapSector = (s: Sector) => {
    const mag = magnets.find((m) => m.key === s.key);
    if (mag) {
      lastId.current = `m:${mag.key}`;
      setHabitFixedTime24('');
      setHabitAnchor(mag.key);
    } else {
      lastId.current = `t:${s.rep}`;
      setHabitFixedTime24(to24(s.rep));
      setHabitAnchor(s.key);
    }
    haptic('tick');
  };
  const jumpToSuggestion = () => {
    const t = conflict.suggestedTime24;
    const m = t ? parseMin(t) : null;
    if (!t || m === null) return;
    lastId.current = `t:${m}`;
    setHabitFixedTime24(t);
    setHabitAnchor(mapMinutesToHabitAnchor(m, prayers, dailyRhythmPlan));
    haptic('click');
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

  const setDur = (v: number) => {
    const next = clamp(Math.round(v / DUR_MIN) * DUR_MIN, DUR_MIN, DUR_MAX);
    if (next !== habitDurationMin) {
      setHabitDurationMin(next);
      haptic('tick');
    }
  };
  const onDurDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    durDrag.current = { x: e.clientX, y: e.clientY, v: habitDurationMin };
  };
  const onDurMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = durDrag.current;
    if (!g) return;
    setDur(g.v + ((e.clientX - g.x) - (e.clientY - g.y)) / 5);
  };
  const onDurKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const up = e.key === 'ArrowRight' || e.key === 'ArrowUp';
    const down = e.key === 'ArrowLeft' || e.key === 'ArrowDown';
    if (!up && !down) return;
    e.preventDefault();
    setDur(habitDurationMin + (up ? DUR_MIN : -DUR_MIN));
  };

  const conflicting = conflict.hasConflict && !anyFree;
  const handleColor = conflicting ? CONFLICT : 'var(--dr-aqua)';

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
                  stroke={on && conflicting ? CONFLICT : tint}
                  strokeOpacity={on ? 0.95 : 0.3}
                  strokeWidth={on ? 1.5 : 0.75}
                />
              );
            })}
          </g>
          {SUN_PAIRS.map(([sk, ek]) => {
            const s = magnets.find((m) => m.key === sk), e = magnets.find((m) => m.key === ek);
            if (!s || !e || e.min <= s.min) return null;
            return <path key={sk} d={sunArc(s.min, e.min)} fill="none" stroke={TINTS[sk]} strokeOpacity={bound?.key === sk || bound?.key === ek ? 0.6 : 0.3} strokeWidth="1.5" strokeLinecap="round" />;
          })}
          {magnets.map((m) => {
            const tint = TINTS[m.key] ?? '#94a3b8';
            const on = bound?.key === m.key;
            if (SUN_KEYS.includes(m.key)) {
              const d = pt(SUN_ARC_R, m.min / 4);
              return <circle key={m.key} cx={d.x} cy={d.y} r={on ? 4.5 : 2.5} fill={tint} fillOpacity={on ? 1 : 0.55} stroke={on ? '#000' : 'none'} strokeWidth="1" />;
            }
            const a = pt(R_HUB + 2, m.min / 4), b = pt(R_IN - 2, m.min / 4);
            return <line key={m.key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={tint} strokeLinecap="round" strokeWidth={on ? 2.5 : 1.5} strokeOpacity={on ? 1 : 0.55} />;
          })}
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
            <line x1={hl.x} y1={hl.y} x2={hp.x} y2={hp.y} stroke={handleColor} strokeOpacity="0.45" strokeWidth="1.5" />
            {(conflicting || bound) && <circle cx={hp.x} cy={hp.y} r="15" fill={handleColor} fillOpacity={conflicting ? 0.28 : 0.18} />}
            <circle cx={hp.x} cy={hp.y} r="9" fill={handleColor} stroke="#000" strokeWidth="2.5" />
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
          <div
            role="slider"
            tabIndex={0}
            aria-label="المدة"
            aria-valuemin={DUR_MIN}
            aria-valuemax={DUR_MAX}
            aria-valuenow={habitDurationMin}
            aria-valuetext={`${habitDurationMin} دقيقة`}
            onPointerDown={onDurDown}
            onPointerMove={onDurMove}
            onPointerUp={() => { durDrag.current = null; }}
            onPointerCancel={() => { durDrag.current = null; }}
            onKeyDown={onDurKey}
            className="flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-white/10 cursor-ew-resize select-none focus:outline-none focus-visible:border-[var(--dr-aqua)]"
            style={{ touchAction: 'none' }}
          >
            <span className="text-[10px] text-zinc-600" aria-hidden>‹</span>
            <span className="font-mono-tabular text-xs font-bold text-white min-w-[34px] text-center">{habitDurationMin}د</span>
            <span className="text-[10px] text-zinc-600" aria-hidden>›</span>
          </div>
          <div className="h-[18px] flex items-center justify-center" aria-live="polite">
            {conflicting ? (
              <button
                type="button"
                onClick={jumpToSuggestion}
                disabled={!conflict.suggestedTime24}
                className="inline-flex items-center gap-1 px-2 h-[18px] rounded-full border text-[10px] font-bold cursor-pointer disabled:cursor-default"
                style={{ borderColor: `${CONFLICT}88`, color: CONFLICT, background: `${CONFLICT}1a` }}
              >
                ⚠ تعارض{conflict.suggestedTime12Ar ? ` ← ${conflict.suggestedTime12Ar}` : ''}
              </button>
            ) : bound ? (
              <span className="text-[10px] font-bold" style={{ color: TINTS[bound.key] ?? '#a1a1aa' }}>
                🧲 {SUN_START_LABEL[bound.key] ?? DYNAMIC_HABIT_ANCHOR_LABELS[bound.key].labelAr}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <button
        type="button"
        aria-pressed={anyFree}
        onClick={() => {
          setHabitAnchor('any-free-slot');
          setHabitFixedTime24('');
          lastId.current = '';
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
