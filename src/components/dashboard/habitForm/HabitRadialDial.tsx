import React from 'react';
import { m as motion } from 'framer-motion';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { magnetLabelAr } from '../../../engines/rhythm/habitMagnet';
import { FRIDAY_WEEKDAY, weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { FluentEmoji } from '../../FluentEmoji';
import { HabitDialPrayerLayer } from './HabitDialPrayerLayer';
import { HabitMagnetStrip } from './HabitMagnetStrip';
import {
  arcPath,
  C,
  CONFLICT,
  DUR_MAX,
  DUR_MIN,
  durationArc,
  HOUR_LABELS,
  pct,
  pt,
  R_HANDLE,
  R_HUB,
  R_ICON,
  R_IN,
  DRAG_ANCHOR_KEYS,
  ringArc,
  SUN_ARC_R,
  SUN_START_LABEL,
  TINTS,
  to24,
  V,
} from './radialDialMath';
import { useHabitDialDrag, type RadialDialProps } from './useHabitDialDrag';

/** Unified 24h smart clock: drag the handle (5-min snap) → anchor derives from time; tap a period → snaps to its time. */
export const HabitRadialDial: React.FC<RadialDialProps> = (props) => {
  const { habitDurationMin, habitMagnet, habitAnchor, habitFixedTime24 } = props;
  const {
    magnetState,
    dialRef,
    snapPulse,
    conflict,
    magnets,
    sectors,
    anyFree,
    bound,
    curMin,
    activeKey,
    activeMeta,
    snapSector,
    jumpToSuggestion,
    onDown,
    onMove,
    onUp,
    onCancel,
    onDurDown,
    onDurMove,
    onDurUp,
    onDurKey,
    selectAnyFree,
  } = useHabitDialDrag(props);

  const conflicting = conflict.hasConflict && !anyFree;
  const handleColor = conflicting ? CONFLICT : 'var(--dr-aqua)';

  const hdeg = curMin / 4;
  const hp = pt(R_HANDLE, hdeg);
  const linkedLabel = habitMagnet ? magnetLabelAr(habitMagnet, weekdayOfIso(props.todayCairoIso) === FRIDAY_WEEKDAY) : null;
  const linked = Boolean(bound || habitMagnet);
  const hl = pt(R_HUB, hdeg);

  return (
    <div className="flex flex-col items-center gap-2" dir="rtl">
      <div
        ref={dialRef}
        className="relative shrink-0 w-[min(280px,100%)] md:w-[min(380px,62dvh)] aspect-square select-none bg-black"
        style={{ touchAction: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        role="slider"
        aria-label="وقت العادة"
        aria-valuemin={0}
        aria-valuemax={1435}
        aria-valuenow={curMin}
        aria-valuetext={formatTime24To12h(to24(curMin), 'ar')}
      >
        <svg viewBox={`0 0 ${V} ${V}`} className="absolute inset-0 w-full h-full" aria-hidden>
          <circle cx={C} cy={C} r={R_HANDLE} fill="none" stroke="var(--color-white)" strokeOpacity="0.08" strokeWidth="1" />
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
          <HabitDialPrayerLayer arcs={magnetState.arcs} period={habitMagnet?.period} edge={habitMagnet?.edge} />
          {magnetState.sessions.map((session) => {
            const key = `sun-${session.id}` as const;
            const tint = TINTS[key];
            const on = habitMagnet?.period === key || bound?.key === key || bound?.key === `${key}-end`;
            const end = session.endMinutes ?? session.startMinutes;
            return (
              <g key={key} opacity={on ? 1 : 0.5}>
                <path d={ringArc(SUN_ARC_R, session.startMinutes, end)} fill="none" stroke={tint} strokeWidth="1.5" strokeLinecap="round" />
                {[session.startMinutes, end].map((min, i) => {
                  const d = pt(SUN_ARC_R, min / 4);
                  return <circle key={i} cx={d.x} cy={d.y} r="2.5" fill={tint} />;
                })}
              </g>
            );
          })}
          {magnets.filter((m) => DRAG_ANCHOR_KEYS.includes(m.key)).map((m) => {
            const on = bound?.key === m.key;
            const a = pt(R_HUB + 2, m.min / 4);
            const b = pt(R_IN - 2, m.min / 4);
            return <line key={m.key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={TINTS[m.key]} strokeLinecap="round" strokeWidth={on ? 2.5 : 1.5} strokeOpacity={on ? 1 : 0.55} />;
          })}
          {Array.from({ length: 24 }, (_, h) => {
            const a = pt(h % 6 === 0 ? 133 : 137, h * 15);
            const b = pt(142, h * 15);
            return <line key={h} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-white)" strokeOpacity="0.4" strokeWidth={h % 6 === 0 ? 1.5 : 1} />;
          })}
          {HOUR_LABELS.map(({ h, t }) => {
            const p = pt(151, h * 15);
            return (
              <text key={h} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="#a1a1aa">{t}</text>
            );
          })}
          {!anyFree && (
            <g fill="none" stroke={handleColor} strokeLinecap="round">
              <path d={durationArc(curMin, habitDurationMin)} strokeWidth="9" strokeOpacity="0.22" />
              <path d={durationArc(curMin, habitDurationMin)} strokeWidth="3" />
            </g>
          )}
          {linked && snapPulse > 0 && (
            <motion.circle key={snapPulse} cx={hp.x} cy={hp.y} fill="none" stroke={handleColor} strokeWidth="2" initial={{ r: 9, opacity: 0.8 }} animate={{ r: 22, opacity: 0 }} transition={{ duration: 0.4 }} />
          )}
          <g opacity={anyFree ? 0.3 : 1}>
            <line x1={hl.x} y1={hl.y} x2={hp.x} y2={hp.y} stroke={handleColor} strokeOpacity="0.45" strokeWidth="1.5" />
            {(conflicting || linked) && <circle cx={hp.x} cy={hp.y} r="15" fill={handleColor} fillOpacity={conflicting ? 0.28 : 0.18} />}
            <circle cx={hp.x} cy={hp.y} r="9" fill={handleColor} stroke="var(--dr-dial-notch)" strokeWidth="2.5" />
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
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black border border-white/10 flex flex-col items-center justify-center gap-1 md:gap-1.5"
          style={{ width: pct(R_HUB * 2), height: pct(R_HUB * 2) }}
        >
          <span className={`font-mono-tabular text-xl md:text-3xl font-bold ${anyFree ? 'text-zinc-500' : 'text-[var(--dr-aqua)]'}`} aria-live="polite">
            {anyFree ? '— : —' : formatTime24To12h(to24(curMin), 'ar')}
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 md:px-3 py-0.5 rounded-full text-[11px] md:text-sm font-bold border"
            style={{ borderColor: `${activeKey ? TINTS[activeKey] : '#52525b'}66`, color: activeKey ? TINTS[activeKey] : '#a1a1aa' }}
          >
            <FluentEmoji emoji={activeMeta.emoji} size={12} />
            {linkedLabel ?? activeMeta.labelAr}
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
            onPointerUp={onDurUp}
            onPointerCancel={onDurUp}
            onKeyDown={onDurKey}
            className="flex items-center gap-1 md:gap-2 px-2.5 md:px-4 py-0.5 md:py-1 rounded-full border border-white/10 cursor-ew-resize select-none focus:outline-none focus-visible:border-[var(--dr-aqua)]"
            style={{ touchAction: 'none' }}
          >
            <span className="text-[10px] md:text-sm text-zinc-600" aria-hidden>‹</span>
            <span className="font-mono-tabular text-xs md:text-sm font-bold text-white min-w-[34px] md:min-w-[42px] text-center">{habitDurationMin}د</span>
            <span className="text-[10px] md:text-sm text-zinc-600" aria-hidden>›</span>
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
            ) : linkedLabel ? (
              <span className="text-[10px] font-bold text-[var(--dr-aqua)]">🧲 مربوط</span>
            ) : bound ? (
              <span className="text-[10px] font-bold" style={{ color: TINTS[bound.key] ?? '#a1a1aa' }}>
                🧲 {SUN_START_LABEL[bound.key] ?? DYNAMIC_HABIT_ANCHOR_LABELS[bound.key].labelAr}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <HabitMagnetStrip
        periods={magnetState.periods}
        magnet={habitMagnet}
        anchor={habitAnchor}
        fixed={Boolean(habitFixedTime24)}
        anyFree={anyFree}
        blockedReason={magnetState.blockedReason}
        onLink={magnetState.link}
        onWithSun={magnetState.withSun}
        onDetach={magnetState.detach}
        onAnyFree={selectAnyFree}
      />
    </div>
  );
};
