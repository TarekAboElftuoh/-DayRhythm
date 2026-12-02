import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import type { DynamicHabitAnchor } from '../../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { haptic } from '../../../services/hapticBridge';
import type { DashboardController } from '../useDashboardController';
import { FluentEmoji } from '../../FluentEmoji';

/** Ring order, clockwise from the top: fajr → night. */
const ANCHOR_KEYS = (Object.keys(DYNAMIC_HABIT_ANCHOR_LABELS) as DynamicHabitAnchor[]).filter((k) => k !== 'any-free-slot');
const DIAL_SIZE = 212;
const ICON_RADIUS = 80;
const ICON_BOX = 34;
const DUR_MIN = 5;
const DUR_MAX = 180;
const DUR_STEP = 5;
const DUR_PX_PER_STEP = 12;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type RadialDialProps = Pick<DashboardController, 'habitAnchor' | 'setHabitAnchor' | 'habitDurationMin' | 'setHabitDurationMin'>;

export const HabitRadialDial: React.FC<RadialDialProps> = ({ habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin }) => {
  const dialRef = useRef<HTMLDivElement>(null);
  const dialDragging = useRef(false);
  const durDrag = useRef<{ x: number; y: number; start: number } | null>(null);

  // ---- Radial day dial -------------------------------------------------------
  const selectAnchorIndex = (idx: number) => {
    const key = ANCHOR_KEYS[idx];
    if (!key || key === habitAnchor) return;
    setHabitAnchor(key);
    haptic('tick');
  };

  const dialIndexAt = (clientX: number, clientY: number): number => {
    const el = dialRef.current;
    if (!el) return -1;
    const r = el.getBoundingClientRect();
    const deg = (Math.atan2(clientY - (r.top + r.height / 2), clientX - (r.left + r.width / 2)) * 180) / Math.PI;
    const fromTop = (((deg + 90) % 360) + 360) % 360;
    return Math.round(fromTop / 45) % ANCHOR_KEYS.length;
  };

  // ---- Center duration scrubber ---------------------------------------------
  const onDurationDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    durDrag.current = { x: e.clientX, y: e.clientY, start: habitDurationMin };
  };
  const onDurationMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = durDrag.current;
    if (!g) return;
    // Up or right = longer.
    const steps = Math.round(((g.y - e.clientY) + (e.clientX - g.x)) / DUR_PX_PER_STEP);
    const next = clamp(g.start + steps * DUR_STEP, DUR_MIN, DUR_MAX);
    if (next !== habitDurationMin) {
      setHabitDurationMin(next);
      haptic('tick');
    }
  };
  const endDurationDrag = () => {
    durDrag.current = null;
  };
  const selectedIdx = ANCHOR_KEYS.indexOf(habitAnchor as (typeof ANCHOR_KEYS)[number]);
  const anyFree = habitAnchor === 'any-free-slot';
  const selectedLabel = DYNAMIC_HABIT_ANCHOR_LABELS[habitAnchor]?.labelAr ?? '';

  return (
        <div className="flex flex-col items-center gap-2">
          <div
            ref={dialRef}
            className="relative rounded-full border-2 border-[var(--dr-aqua)]/60 bg-black select-none"
            style={{ width: DIAL_SIZE, height: DIAL_SIZE, touchAction: 'none' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              dialDragging.current = true;
              selectAnchorIndex(dialIndexAt(e.clientX, e.clientY));
            }}
            onPointerMove={(e) => {
              if (!dialDragging.current) return;
              selectAnchorIndex(dialIndexAt(e.clientX, e.clientY));
            }}
            onPointerUp={() => {
              dialDragging.current = false;
            }}
            onPointerCancel={() => {
              dialDragging.current = false;
            }}
          >
            {ANCHOR_KEYS.map((key, idx) => {
              const meta = DYNAMIC_HABIT_ANCHOR_LABELS[key];
              const angle = ((idx * 45 - 90) * Math.PI) / 180;
              const cx = DIAL_SIZE / 2 + ICON_RADIUS * Math.cos(angle);
              const cy = DIAL_SIZE / 2 + ICON_RADIUS * Math.sin(angle);
              const selected = idx === selectedIdx;
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={meta.labelAr}
                  aria-pressed={selected}
                  onClick={() => selectAnchorIndex(idx)}
                  className="absolute flex items-center justify-center rounded-full cursor-pointer"
                  style={{ width: ICON_BOX, height: ICON_BOX, left: cx - ICON_BOX / 2, top: cy - ICON_BOX / 2 }}
                >
                  {selected && (
                    <motion.span
                      layoutId="habit-dial-indicator"
                      transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                      className="absolute inset-0 rounded-full border-2 border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15"
                    />
                  )}
                  <FluentEmoji emoji={meta.emoji} size={18} />
                </button>
              );
            })}

            <div
              onPointerDown={onDurationDown}
              onPointerMove={onDurationMove}
              onPointerUp={endDurationDrag}
              onPointerCancel={endDurationDrag}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full bg-[var(--dr-aqua)]/10 border border-[var(--dr-aqua)]/35 flex flex-col items-center justify-center cursor-ns-resize"
              style={{ touchAction: 'none' }}
              aria-label="المدة، اسحب للتعديل"
              role="slider"
              aria-valuemin={DUR_MIN}
              aria-valuemax={DUR_MAX}
              aria-valuenow={habitDurationMin}
            >
              <span className="font-mono-tabular text-xl font-bold text-[var(--dr-aqua)]">{habitDurationMin}د</span>
              <span className="text-xs text-zinc-500">اسحب</span>
            </div>
          </div>
          <button
            type="button"
            aria-pressed={anyFree}
            onClick={() => { setHabitAnchor('any-free-slot'); haptic('tick'); }}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border text-xs font-bold cursor-pointer transition-colors ${
              anyFree ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'border-white/10 bg-black text-zinc-400 hover:text-white'
            }`}
          >
            <FluentEmoji emoji={DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].emoji} size={14} />
            {DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'].labelAr}
          </button>
          {!anyFree && <p className="text-xs text-zinc-400">{selectedLabel}</p>}
        </div>
  );
};
