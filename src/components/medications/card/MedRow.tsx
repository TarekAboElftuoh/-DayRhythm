import React, { useRef } from 'react';
import { AnimatePresence, m, useDragControls } from 'framer-motion';
import { Check } from 'lucide-react';
import { MotionMaxScope } from '../../ui/MotionMaxScope';
import { type DoseChip } from './DoseChipsToday';
import { MedBadge, type MedBadgeState } from './MedBadge';
import { MedRowDetail, type MedRowStock } from './MedRowDetail';
import type { MedSafetyViewModel } from './MedSafetyDetails';
import { StockGauge } from './StockGauge';
import { type WeekCell } from './WeekStrip';

export interface MedRowProps {
  name: string;
  subtitle: string;
  badgeState: MedBadgeState;
  takenToday: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onTake: () => void;
  todayDoses: ReadonlyArray<DoseChip>;
  onToggleDose: (doseId: string) => void;
  weekCells: ReadonlyArray<WeekCell>;
  onToggleWeekDay: (dateIso: string) => void;
  stock?: MedRowStock | null;
  safety?: MedSafetyViewModel;
  note?: string;
  onBuy?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  className?: string;
}

const EDGE_GUARD_PX = 28;
const SWIPE_TAKE_THRESHOLD_PX = 90;

function formatBdiText(text: string): React.ReactNode {
  const parts = text.split(/([A-Za-z0-9:./+-]+)/g);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <bdi key={idx} dir="ltr" className="tabular-nums">
        {part}
      </bdi>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

/**
 * 64px medication row with 44px badge, expandable name/subtitle, thin 4px stock bar,
 * and 44px Take circle. Tapping the row toggles details; only the Take circle or
 * a 28px-edge-guarded swipe logs a dose.
 */
export function MedRow({
  name,
  subtitle,
  badgeState,
  takenToday,
  isExpanded,
  onToggleExpand,
  onTake,
  todayDoses,
  onToggleDose,
  weekCells,
  onToggleWeekDay,
  stock,
  safety,
  note,
  onBuy,
  onEdit,
  onDelete,
  className = '',
}: MedRowProps): React.ReactElement {
  const controls = useDragControls();
  const suppressTapUntilRef = useRef(0);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.clientX >= EDGE_GUARD_PX && e.clientX <= window.innerWidth - EDGE_GUARD_PX) {
      controls.start(e);
    }
  };

  const handleRowClick = () => {
    if (performance.now() < suppressTapUntilRef.current) return;
    onToggleExpand();
  };

  const hasStock = Boolean(stock && stock.remaining >= 0);

  return (
    <div
      dir="rtl"
      className={`overflow-hidden rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-white ${className}`.trim()}
    >
      <MotionMaxScope>
        <m.div
          drag="x"
          dragControls={controls}
          dragListener={false}
          dragDirectionLock
          dragSnapToOrigin
          dragElastic={0.25}
          dragConstraints={{ left: -120, right: 120 }}
          onDragEnd={(_, info) => {
            if (Math.abs(info.offset.x) > 8) {
              suppressTapUntilRef.current = performance.now() + 350;
            }
            if (!takenToday && Math.abs(info.offset.x) > SWIPE_TAKE_THRESHOLD_PX) {
              onTake();
            }
          }}
          style={{ touchAction: 'pan-y' }}
          className="flex min-h-[64px] w-full items-center gap-3 px-3 py-2"
        >
          <button
            type="button"
            onPointerDown={handlePointerDown}
            onClick={handleRowClick}
            aria-expanded={isExpanded}
            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-start focus-visible:outline-2 focus-visible:outline-[var(--dr-aqua)]"
          >
            <MedBadge name={name} state={badgeState} />

            <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
              <span className="truncate text-sm font-semibold">{name}</span>
              {subtitle && (
                <span className="truncate text-xs text-[var(--text-muted)]">
                  {formatBdiText(subtitle)}
                </span>
              )}
            </span>
          </button>

          {hasStock && stock && (
            <div className="w-12 shrink-0" aria-hidden="true">
              <StockGauge
                remaining={stock.remaining}
                total={stock.total}
                daysLeft={stock.daysLeft}
              />
            </div>
          )}

          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onTake();
            }}
            aria-pressed={takenToday}
            aria-label={takenToday ? `تم أخذ ${name}` : `تأكيد أخذ ${name}`}
            className={`inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
              takenToday
                ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/20 text-[var(--dr-aqua)]'
                : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-white/5 text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/50 hover:text-[var(--dr-aqua)]'
            }`}
          >
            <Check className="h-5 w-5" aria-hidden="true" />
          </button>
        </m.div>
      </MotionMaxScope>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <MotionMaxScope>
            <m.div
              key="detail"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="overflow-hidden"
            >
              <MedRowDetail
                todayDoses={todayDoses}
                onToggleDose={onToggleDose}
                weekCells={weekCells}
                onToggleWeekDay={onToggleWeekDay}
                stock={stock}
                safety={safety}
                note={note}
                onBuy={onBuy}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            </m.div>
          </MotionMaxScope>
        )}
      </AnimatePresence>
    </div>
  );
}
