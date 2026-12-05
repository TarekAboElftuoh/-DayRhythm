import React from 'react';
import { m as motion } from 'framer-motion';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { magnetLabelAr } from '../../../engines/rhythm/habitMagnet';
import { FRIDAY_WEEKDAY, weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { FluentEmoji } from '../../FluentEmoji';
import { conflictMessageAr } from './habitChoiceConflict';
import { HabitConflictSlot } from './HabitConflictSlot';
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
  ringArc,
  sleepWakeTicks,
  SUN_ARC_R,
  SUN_START_LABEL,
  TINTS,
  to24,
  V,
} from './radialDialMath';
import { useHabitDialDrag, type RadialDialProps } from './useHabitDialDrag';

/**
 * Unified 24h smart clock: drag the handle (5-min snap) → anchor derives from time; tap a period → snaps to its time.
 * Renders dial, warning slot and strip as siblings so the modal can place them in its phone / PC layout.
 */
export const HabitRadialDial: React.FC<RadialDialProps & {
  habitName: string; habitEmoji: string; reminderOnly: boolean; onToggleReminder: () => void; compactMobile?: boolean;
}> = (props) => {
  const { habitDurationMin, habitMagnet, habitAnchor, habitFixedTime24, reminderOnly, onToggleReminder, compactMobile = false } = props;
  const {
    magnetState,
    dialRef,
    isDragging,
    snapPulse,
    conflict,
    sectors,
    anyFree,
    bound,
    curMin,
    handle,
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

  const hdeg = handle.min / 4;
  const hp = pt(R_HANDLE, hdeg);
  const isFriday = weekdayOfIso(props.todayCairoIso) === FRIDAY_WEEKDAY;
  const linkedLabel = habitMagnet ? magnetLabelAr(habitMagnet, isFriday) : null;
  const [clock, meridiem] = anyFree ? ['— : —', 'ص'] : formatTime24To12h(to24(curMin), 'ar').split(' ');
  const linked = Boolean(bound || habitMagnet);
  const hl = pt(R_HUB, hdeg);

  return (
    <>
      <div
        ref={dialRef}
        className={`relative shrink-0 self-center transition-[width] duration-200 ease-out ${
          compactMobile
            ? 'w-[min(196px,calc(100vw-48px),30dvh)]'
            : 'w-[min(300px,calc(100vw-48px),46dvh)]'
        } md:w-[min(380px,62dvh)] lg:w-[var(--habit-dial)] aspect-square select-none bg-black lg:col-start-1 lg:row-start-1 lg:row-span-4 lg:self-start`}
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
          {sleepWakeTicks(props.dailyRhythmPlan).map((m) => {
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
              <text key={h} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="var(--text-muted)">{t}</text>
            );
          })}
          {!anyFree && !reminderOnly && (
            <g fill="none" stroke={handleColor} strokeLinecap="round">
              <path d={durationArc(handle.min, habitDurationMin, handle.side)} strokeWidth="9" strokeOpacity="0.22" />
              <path d={durationArc(handle.min, habitDurationMin, handle.side)} strokeWidth="3" />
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
              className="absolute flex items-center justify-center min-w-[32px] min-h-[32px] rounded-full cursor-pointer -translate-x-1/2 -translate-y-1/2 lg:[&>*]:scale-[1.7]"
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
          <span className={`font-mono-tabular inline-flex items-baseline justify-center gap-[0.3em] whitespace-nowrap text-xl md:text-3xl lg:text-[length:calc(var(--habit-dial)*0.08)] font-bold ${anyFree ? 'text-zinc-500' : 'text-[var(--dr-aqua)]'}`} aria-live="polite">
            {/* Fixed widths: ص / م and 9:55 / 10:00 never shift the text. */}
            <span dir="ltr" className="inline-block w-[5ch] text-center">{clock}</span>
            <span className={`inline-block w-[1.2em] text-center ${anyFree ? 'invisible' : ''}`}>{meridiem}</span>
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 md:px-3 py-0.5 rounded-full whitespace-nowrap text-[11px] md:text-sm lg:text-base font-bold border"
            style={{ borderColor: `${activeKey ? TINTS[activeKey] : '#52525b'}66`, color: activeKey ? TINTS[activeKey] : 'var(--text-muted)' }}
          >
            <FluentEmoji emoji={activeMeta.emoji} size={12} />
            {linkedLabel ?? activeMeta.labelAr}
          </span>
          <div className="flex items-center gap-1">
          {!reminderOnly && <div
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
            className="flex items-center gap-1 md:gap-2 px-2 md:px-4 py-0.5 md:py-1 rounded-full border border-white/10 cursor-ew-resize select-none focus:outline-none focus-visible:border-[var(--dr-aqua)]"
            style={{ touchAction: 'none' }}
          >
            <span className="text-[10px] md:text-sm text-zinc-600" aria-hidden>‹</span>
            <span className="font-mono-tabular text-xs md:text-sm lg:text-base font-bold text-white min-w-[34px] md:min-w-[42px] lg:min-w-[52px] text-center">{habitDurationMin}د</span>
            <span className="text-[10px] md:text-sm text-zinc-600" aria-hidden>›</span>
          </div>}
          <button
            type="button"
            aria-pressed={reminderOnly}
            onClick={onToggleReminder}
            className={`relative whitespace-nowrap rounded-full border px-1.5 md:px-2 py-0.5 md:py-1 text-[10px] md:text-sm font-bold cursor-pointer after:absolute after:-inset-y-2 after:inset-x-0 after:content-[''] ${
              reminderOnly ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-white/10 text-zinc-400'
            }`}
          >
            🔔 تذكير فقط
          </button>
          </div>
          <div className="h-[18px] flex items-center justify-center" aria-live="polite">
            {linkedLabel ? (
              <span className="text-[10px] lg:text-xs font-bold text-[var(--dr-aqua)]">🧲 مربوط</span>
            ) : bound ? (
              <span className="text-[10px] lg:text-xs font-bold" style={{ color: TINTS[bound.key] ?? 'var(--text-muted)' }}>
                🧲 {SUN_START_LABEL[bound.key] ?? DYNAMIC_HABIT_ANCHOR_LABELS[bound.key].labelAr}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <HabitConflictSlot
        message={conflicting ? conflictMessageAr(conflict, habitMagnet, isFriday) : null}
        suggestionAr={conflict.suggestedTime24 ? conflict.suggestedTime12Ar : null}
        onJump={jumpToSuggestion}
      />

      <div className="w-full min-w-0 lg:col-start-2 lg:row-start-3">
        <HabitMagnetStrip
          periods={magnetState.periods}
          magnet={habitMagnet}
          slot={magnetState.slot}
          sideReason={magnetState.sideReason}
          habitName={props.habitName}
          habitEmoji={props.habitEmoji}
          anyFree={anyFree}
          isDragging={isDragging}
          onLink={magnetState.link}
          onDetach={magnetState.detach}
          onAnyFree={selectAnyFree}
        />
      </div>
    </>
  );
};
