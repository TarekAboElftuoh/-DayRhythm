import React from 'react';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { formatTime24To12h } from '../../../engines/prayerEngine';
import { magnetLabelAr } from '../../../engines/rhythm/habitMagnet';
import { FRIDAY_WEEKDAY, weekdayOfIso } from '../../../engines/prayer/prayerWindows';
import { FluentEmoji } from '../../FluentEmoji';
import { sectorIconMin } from './dialDuration';
import { conflictMessageAr } from './habitChoiceConflict';
import { HabitConflictSlot } from './HabitConflictSlot';
import { HabitDialArtwork } from './HabitDialArtwork';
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
import { useHabitDialDrag, type RadialDialProps } from './useHabitDialDrag';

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
    onDown,
    onMove,
    onUp,
    onCancel,
    onDialKey,
    onDurDown,
    onDurMove,
    onDurUp,
    onDurKey,
    selectAnyFree,
  } = useHabitDialDrag(props);

  const conflicting = conflict.hasConflict && !anyFree;

  const isFriday = weekdayOfIso(props.todayCairoIso) === FRIDAY_WEEKDAY;
  const linkedLabel = habitMagnet ? magnetLabelAr(habitMagnet, isFriday) : null;
  const [clock, meridiem] = anyFree ? ['', ''] : formatTime24To12h(to24(curMin), 'ar').split(' ');

  return (
    <>
      <div
        ref={dialRef}
        tabIndex={0}
        className="dr-press dr-press--flat relative shrink-0 self-center w-[min(86vw,340px,100%)] md:w-[min(380px,62dvh)] lg:w-[var(--habit-dial)] aspect-square select-none rounded-full bg-[var(--dr-modal-surface)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--dr-aqua)] lg:col-start-1 lg:row-start-1 lg:row-span-4 lg:self-start"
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
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => snapSector(s)}
              className="dr-press dr-press--chip absolute flex items-center justify-center min-w-11 min-h-11 rounded-full cursor-pointer -translate-x-1/2 -translate-y-1/2 lg:[&>*]:scale-[1.7]"
              style={{ left: pct(mid.x), top: pct(mid.y), width: '9%', height: '9%', opacity: anyFree ? 0.4 : 1 }}
            >
              <FluentEmoji emoji={meta.emoji} size={16} />
            </button>
          );
        })}

        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--dr-modal-surface)] border border-hairline flex flex-col items-center justify-center gap-1 md:gap-2 px-2 overflow-hidden"
          style={{ width: pct(R_HUB * 2), height: pct(R_HUB * 2) }}
        >
          <span className={`font-mono-tabular inline-flex items-baseline justify-center gap-[0.3em] whitespace-nowrap dr-phone-title text-lg sm:text-xl md:text-3xl lg:text-[length:calc(var(--habit-dial)*0.08)] font-semibold ${anyFree ? 'invisible' : 'text-[var(--dr-aqua)]'}`} aria-live="polite" aria-hidden={anyFree}>
            {/* Fixed widths: ص / م and 9:55 / 10:00 never shift the text. */}
            <bdi dir="ltr" className="inline-block w-[5ch] text-center">{clock}</bdi>
            <span className="inline-block w-[1.2em] text-center">{meridiem}</span>
          </span>
          <span
            className="inline-flex items-center gap-1 px-2 md:px-3 py-1 rounded-full whitespace-nowrap max-w-[92%] truncate dr-phone-body text-[11px] md:text-sm lg:text-base font-semibold border border-hairline text-ink"
          >
            <FluentEmoji emoji={activeMeta.emoji} size={12} />
            {linkedLabel ?? activeMeta.labelAr}
          </span>
          <div className="flex items-center justify-center gap-1 max-w-[94%]">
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
            className="dr-press dr-press--flat flex min-h-11 min-w-11 items-center gap-1 md:gap-2 px-2 md:px-4 rounded-full border border-hairline cursor-ew-resize select-none focus:outline-none focus-visible:border-[var(--dr-aqua)]"
            style={{ touchAction: 'none' }}
          >
            <span className="dr-phone-body text-[11px] md:text-sm text-[var(--text-muted)]" aria-hidden="true">‹</span>
            <span className="font-mono-tabular dr-phone-meta text-xs md:text-sm lg:text-base font-semibold text-ink min-w-[34px] md:min-w-[42px] lg:min-w-[52px] text-center"><bdi dir="ltr">{habitDurationMin}</bdi> د</span>
            <span className="dr-phone-body text-[11px] md:text-sm text-[var(--text-muted)]" aria-hidden="true">›</span>
          </div>}
          <button
            type="button"
            aria-pressed={reminderOnly}
            onClick={onToggleReminder}
            className={`dr-press dr-press--chip relative whitespace-nowrap rounded-full border px-2 py-1 dr-phone-body text-[11px] md:text-sm font-semibold cursor-pointer transition-colors after:absolute after:top-1/2 after:-translate-y-1/2 after:inset-x-0 after:min-h-[44px] after:content-[''] ${
              reminderOnly ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]' : 'border-hairline text-[var(--text-muted)]'
            }`}
          >
            تذكير فقط
          </button>
          </div>
          <div className="h-[18px] flex items-center justify-center" aria-live="polite">
            {linkedLabel ? (
              <span className="dr-phone-meta text-[11px] lg:text-xs font-semibold text-[var(--dr-aqua)]">مربوط</span>
            ) : bound ? (
              <span className="dr-phone-meta text-[11px] lg:text-xs font-semibold text-ink">
                {SUN_START_LABEL[bound.key] ?? DYNAMIC_HABIT_ANCHOR_LABELS[bound.key].labelAr}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <HabitConflictSlot dragging={isDragging}
        message={conflicting ? conflictMessageAr(conflict, habitMagnet, isFriday) : null}
        whenAr={conflicting ? conflict.overlapAr ?? null : null} beforeAdhan={conflicting && Boolean(conflict.beforeAdhan)}
        softNote={!conflicting ? conflict.softNoteAr ?? null : null}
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
