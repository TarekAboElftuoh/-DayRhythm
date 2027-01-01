import React from 'react';
import { Clock, Minus, Plus } from 'lucide-react';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { magnetLabelAr } from '../../../engines/rhythm/habitMagnet';
import { FRIDAY_WEEKDAY, weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { FluentEmoji } from '../../FluentEmoji';
import { TimeRange, TimeText } from '../../ui/TimeText';
import { sectorIconMin } from './dialDuration';
import { conflictMessageAr } from './habitChoiceConflict';
import { rangedDurationMin } from './habitSubmit';
import { HabitConflictSlot } from './HabitConflictSlot';
import { HabitDialArtwork } from './HabitDialArtwork';
import { HabitFormHeading } from './HabitFormHeading';
import { HabitMagnetStrip } from './HabitMagnetStrip';
import {
  DUR_MAX,
  DUR_MIN,
  minToDeg,
  pct,
  pt,
  R_HUB,
  R_ICON,
  SUN_START_LABEL,
  to24,
} from './radialDialMath';
import { wrapDayMin } from './habitDialMath';
import { useHabitDialDrag, type RadialDialProps } from './useHabitDialDrag';

const STEP = 'dr-press flex min-h-11 min-w-11 items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-default [&>svg]:size-4';

/**
 * Unified 24h smart clock: drag the handle (5-min snap) → anchor derives from time; tap a period → snaps to its time.
 * Renders dial, warning slot and strip as siblings so the modal can place them in its phone / PC layout.
 */
export const HabitRadialDial: React.FC<RadialDialProps & {
  habitName: string; habitEmoji: string; reminderOnly: boolean; onToggleReminder: () => void;
}> = (props) => {
  const { habitDurationMin, habitMagnet, habitAnchor, habitFixedTime24, reminderOnly, onToggleReminder } = props;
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
    displayDur,
    handle,
    activeKey,
    activeMeta,
    snapSector,
    jumpToSuggestion,
    onIconDown,
    onDown,
    onMove,
    onUp,
    onCancel,
    onDialKey,
    onDurDown,
    onDurMove,
    onDurUp,
    onDurKey,
    bumpDur,
    selectAnyFree,
  } = useHabitDialDrag(props);

  const conflicting = conflict.hasConflict && !anyFree;
  const rangedMin = rangedDurationMin(habitMagnet, magnetState.slot);
  const shownDur = rangedMin ?? habitDurationMin;

  const isFriday = weekdayOfIso(props.todayCairoIso) === FRIDAY_WEEKDAY;
  const linkedLabel = habitMagnet ? magnetLabelAr(habitMagnet, isFriday) : null;
  const timeLabel = (min: number) => formatTime24To12h(to24(min), 'ar');
  const placeLabel = linkedLabel ?? (bound && SUN_START_LABEL[bound.key]) ?? activeMeta.labelAr;

  return (
    <>
      <div className="contents lg:col-start-1 lg:row-start-1 lg:row-span-4 lg:flex lg:flex-col lg:self-start">
      <div
        ref={dialRef}
        tabIndex={0}
        className="dr-press relative shrink-0 self-center w-[min(86vw,340px,100%)] md:w-[min(380px,62dvh)] lg:w-[var(--habit-dial)] aspect-square select-none rounded-full bg-[var(--dr-modal-surface)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)]"
        style={{ touchAction: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onKeyDown={onDialKey}
        role="slider"
        aria-label="وقت العادة"
        aria-valuemin={0}
        aria-valuemax={1435}
        aria-valuenow={curMin}
        aria-valuetext={formatTime24To12h(to24(curMin), 'ar')}
      >
        <HabitDialArtwork
          activeKey={activeKey} anyFree={anyFree} bound={bound} conflicting={conflicting}
          displayDur={displayDur} habitDurationMin={habitDurationMin} habitMagnet={habitMagnet}
          handle={handle} magnetState={magnetState} reminderOnly={reminderOnly} sectors={sectors} snapPulse={snapPulse}
        />

        {sectors.filter((s) => s.primary).map((s) => {
          const at = sectorIconMin(s.from, s.to, magnetState.arcs);
          if (at === null) return null;
          const mid = pt(R_ICON, minToDeg(at));
          const meta = DYNAMIC_HABIT_ANCHOR_LABELS[s.key];
          return (
            <button
              key={s.key}
              type="button"
              aria-label={meta.labelAr}
              aria-pressed={s.key === activeKey}
              onPointerDown={onIconDown}
              onClick={() => snapSector(s)}
              className="dr-press absolute flex items-center justify-center min-w-11 min-h-11 rounded-full cursor-pointer -translate-x-1/2 -translate-y-1/2 lg:[&>*]:scale-[1.7]"
              style={{ left: pct(mid.x), top: pct(mid.y), width: '9%', height: '9%', opacity: anyFree ? 0.4 : 1 }}
            >
              <FluentEmoji emoji={meta.emoji} size={16} />
            </button>
          );
        })}

        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dr-modal-surface)] border border-hairline flex flex-col items-center justify-center md:gap-1"
          style={{ width: pct(R_HUB * 2), height: pct(R_HUB * 2) }}
        >
          <span className={`whitespace-nowrap font-mono-tabular tabular-nums text-xl max-[379px]:text-[17px] md:text-2xl lg:text-[length:calc(var(--habit-dial)*0.056)] leading-tight font-semibold ${anyFree ? 'hidden' : 'text-[var(--dr-aqua)]'}`} aria-live="polite">
            {!anyFree && (reminderOnly || !displayDur
              ? <TimeText value={timeLabel(curMin)} />
              : <TimeRange from={timeLabel(curMin)} to={timeLabel(wrapDayMin(curMin + displayDur))} />)}
          </span>
          <span className="inline-flex max-w-[92%] items-center gap-1.5 truncate whitespace-nowrap text-[15px] leading-6 md:text-base lg:text-lg font-semibold text-ink">
            <FluentEmoji emoji={activeMeta.emoji} size={16} />
            {placeLabel}
          </span>
          {!reminderOnly && (
            <div className="relative isolate flex items-center text-[var(--dr-ink-on-wash)] before:absolute before:inset-x-0 before:inset-y-1 before:-z-10 before:rounded-xl before:border before:border-hairline before:bg-well">
              <button type="button" aria-label="زيادة المدة" disabled={rangedMin !== null || habitDurationMin >= DUR_MAX} onClick={() => bumpDur(1)} className={STEP}><Plus strokeWidth={2} aria-hidden="true" /></button>
              <div
                role="slider"
                tabIndex={0}
                aria-label="المدة"
                aria-valuemin={DUR_MIN}
                aria-valuemax={DUR_MAX}
                aria-valuenow={shownDur}
                aria-valuetext={`${shownDur} دقيقة`}
                aria-disabled={rangedMin !== null}
                onPointerDown={onDurDown}
                onPointerMove={onDurMove}
                onPointerUp={onDurUp}
                onPointerCancel={onDurUp}
                onKeyDown={onDurKey}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg whitespace-nowrap font-mono-tabular text-[15px] lg:text-base font-semibold text-ink cursor-ew-resize select-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)]"
                style={{ touchAction: 'none' }}
              >
                <span><bdi dir="ltr">{shownDur}</bdi> د</span>
              </div>
              <button type="button" aria-label="تقليل المدة" disabled={rangedMin !== null || habitDurationMin <= DUR_MIN} onClick={() => bumpDur(-1)} className={STEP}><Minus strokeWidth={2} aria-hidden="true" /></button>
            </div>
          )}
          <button
            type="button"
            aria-pressed={reminderOnly}
            onClick={onToggleReminder}
            className={`dr-press min-h-11 cursor-pointer whitespace-nowrap rounded-xl px-3 text-[13px] lg:text-sm font-semibold text-[var(--dr-ink-on-wash)] ${reminderOnly ? 'dr-chosen border' : ''}`}
          >
            تذكير فقط
          </button>
        </div>
      </div>

      <HabitConflictSlot dragging={isDragging} hasSun={magnetState.sessions.length > 0}
        message={conflicting ? conflictMessageAr(conflict, habitMagnet, isFriday) : null}
        whenAr={conflicting ? conflict.overlapAr ?? null : null} beforeAdhan={conflicting && Boolean(conflict.beforeAdhan)}
        softNote={!conflicting ? conflict.softNoteAr ?? null : null}
        suggestionAr={conflict.suggestedTime24 ? conflict.suggestedTime12Ar : null}
        onJump={jumpToSuggestion}
      />
      </div>

      <div className="w-full min-w-0 lg:col-start-2 lg:row-start-2">
        <HabitFormHeading icon={<Clock strokeWidth={1.75} />}>الوقت</HabitFormHeading>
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
