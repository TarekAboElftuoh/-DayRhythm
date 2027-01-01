import { useMemo, useRef, useState } from 'react';
import { Moon } from 'lucide-react';
import { formatMinutes12h } from '../../../engines/prayerEngine';
import { findLockedAt } from '../../dashboard/medLockedAnchors';
import { ScrubTrack } from '../../ui/scrub/ScrubTrack';
import { TimeText } from '../../ui/TimeText';
import { createAwakeTrackScale } from './awakeTrackScale';
import type { DoseSchedule } from './useDoseSchedule';
import type { MedDraftForm } from './useMedDraft';

const DAY_MIN = 1440;
const STEP = 5;
const DEFAULT_WAKE_MIN = 390;
const DEFAULT_BEDTIME_MIN = 1380;
/** Finger travel that turns a tap (select a dose) into a drag (move it). */
const DRAG_PX = 4;

/** The waking day with its doses. Tap selects the nearest dose, drag moves it, arrows step 5 minutes. */
export function DoseStrip({ form, schedule }: { form: MedDraftForm; schedule: DoseSchedule }) {
  const { draft: { times24 }, locked, wakeMin, bedtimeMin } = form;
  const scale = useMemo(() => {
    const wake = Math.round(wakeMin / STEP) * STEP;
    const bed = Math.round(bedtimeMin / STEP) * STEP;
    const span = (bed - wake) % DAY_MIN;
    return Number.isFinite(span) && span !== 0
      ? createAwakeTrackScale(wake, bed) : createAwakeTrackScale(DEFAULT_WAKE_MIN, DEFAULT_BEDTIME_MIN);
  }, [wakeMin, bedtimeMin]);
  const firstMin = scale.fromPos(0);
  const press = useRef<{ x: number; index: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  const minutes = times24.map((_, i) => schedule.minuteAt(i));
  const keyboardIndex = schedule.selected ?? 0;
  const value = minutes[keyboardIndex] ?? firstMin;
  const at = (position: number) => {
    const next = scale.fromPos(position);
    return position > scale.sleepStartFrac && next === firstMin ? (firstMin - STEP + DAY_MIN) % DAY_MIN : next;
  };
  if (!times24.length) return null;

  return (
    <div className="grid gap-1"
      onPointerDownCapture={(e) => {
        const track = e.currentTarget.querySelector('[role="slider"]')?.getBoundingClientRect();
        if (!track || e.clientY > track.bottom) { press.current = null; return; }
        const position = (e.clientX - track.left) / Math.max(1, track.width);
        const index = minutes.reduce((best, min, i) =>
          (Math.abs(scale.toPos(min) - position) < Math.abs(scale.toPos(minutes[best]) - position) ? i : best), 0);
        press.current = { x: e.clientX, index, moved: false };
        schedule.select(index);
      }}
      onPointerMoveCapture={(e) => {
        if (press.current && Math.abs(e.clientX - press.current.x) >= DRAG_PX) press.current.moved = true;
      }}
      onPointerUp={() => { press.current = null; }}
      onPointerCancel={() => { press.current = null; }}
    >
      <ScrubTrack
        value={value} min={0} max={DAY_MIN - STEP} step={STEP} span={DAY_MIN}
        toValue={at} fromValue={scale.toPos}
        resolve={(prev, next) => {
          const held = press.current;
          if (!held) return schedule.resolveDrag(keyboardIndex, prev, next);
          // Until the finger travels, the track answers with the held dose's own minute.
          return held.moved ? schedule.resolveDrag(held.index, prev, next) : minutes[held.index];
        }}
        onChange={(min) => {
          // A tap only selects. The track rounds to 5 minutes, which would move a dose saved at 08:03.
          if (press.current && !press.current.moved) return;
          const index = press.current?.index ?? keyboardIndex;
          if (!press.current) schedule.select(index);
          if (min !== minutes[index]) schedule.dragTo(index, min);
        }}
        onScrubbing={setDragging}
        onRelease={(min) => {
          const held = press.current;
          if (held?.moved) schedule.release(held.index, min);
        }}
        aria-label="مواعيد الجرعات على مدار اليوم" aria-valuetext={formatMinutes12h(value)}
        className="relative h-11 w-full cursor-pointer overflow-hidden rounded-xl [container-type:inline-size]"
      >
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 flex items-center justify-center bg-track"
          style={{ left: `${scale.sleepStartFrac * 100}%`, width: `${(1 - scale.sleepStartFrac) * 100}%` }}>
          <Moon strokeWidth={1.75} className="size-3.5 text-[var(--text-muted)]" />
        </span>
        {locked.flatMap((band, i) => scale.mapInterval(band.startMin, band.endMin).map((seg, j) => seg.startFrac < scale.sleepStartFrac && (
          <span key={`${band.startMin}-${i}-${j}`} aria-hidden="true" className="pointer-events-none absolute inset-y-0 bg-[var(--text-muted)]/16"
            style={{ left: `${seg.startFrac * 100}%`, width: `${Math.max(0.5, (Math.min(seg.endFrac, scale.sleepStartFrac) - seg.startFrac) * 100)}%` }} />
        )))}
        {minutes.map((min, i) => {
          const active = i === schedule.selected;
          const clash = findLockedAt(min, locked);
          const tone = clash ? 'border-[var(--dr-warning)]' : 'border-[var(--dr-aqua)]';
          const fill = active ? 'bg-[var(--dr-modal-surface)]' : clash ? 'bg-[var(--dr-warning)]' : 'bg-[var(--dr-aqua)]';
          return (
            <span key={i} aria-hidden="true"
              className={`pointer-events-none absolute left-0 top-1/2 rounded-full ${tone} ${fill} ${active ? '-ml-2.5 -mt-2.5 size-5 border-[5px]' : '-ml-1.5 -mt-1.5 size-3'} ${dragging ? '' : 'motion-safe:transition-transform motion-safe:duration-[240ms] motion-safe:ease-out'}`}
              style={{ transform: `translateX(clamp(10px, ${scale.toPos(min) * 100}cqw, calc(100cqw - 10px)))` }} />
          );
        })}
      </ScrubTrack>
      <div dir="ltr" aria-hidden="true" className="flex justify-between text-[13px] leading-5 text-[var(--text-muted)]">
        <TimeText value={formatMinutes12h(firstMin)} /><TimeText value={formatMinutes12h(Math.round(bedtimeMin / STEP) * STEP % DAY_MIN)} />
      </div>
    </div>
  );
}
