import React, { useRef } from 'react';
import { m, useDragControls } from 'framer-motion';
import { Check } from 'lucide-react';
import { MedBadge, type MedBadgeState } from './MedBadge';
import type { MedRowStock } from './MedRowDetail';
import { StockGauge } from './StockGauge';

export interface MedRowProps {
  name: string;
  subtitle: string;
  badgeState: MedBadgeState;
  takenToday: boolean;
  /** No timed doses today, so the row itself must offer the log button. */
  untimed: boolean;
  onOpen: () => void;
  onTake: () => void;
  stock?: MedRowStock | null;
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
 * 56px medication row: badge, name, thin stock bar. Tapping opens the detail sheet; only the
 * trailing button or a 28px-edge-guarded swipe logs a dose.
 */
export function MedRow({
  name,
  subtitle,
  badgeState,
  takenToday,
  untimed,
  onOpen,
  onTake,
  stock,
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
    onOpen();
  };

  const hasStock = Boolean(stock && stock.remaining >= 0);
  const settled = takenToday || badgeState === 'skipped';
  const showToggle = takenToday || (untimed && badgeState !== 'skipped');

  return (
    <div dir="rtl" className="overflow-hidden border-b border-hairline last:border-b-0">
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
        className="flex min-h-[56px] w-full items-center gap-3 px-2 py-1.5"
      >
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onClick={handleRowClick}
          aria-haspopup="dialog"
          className="dr-press dr-press--flat flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-start focus-visible:outline-2 focus-visible:outline-[var(--dr-aqua)]"
        >
          <MedBadge name={name} state={badgeState} />

          <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
            <span className={`truncate text-sm font-semibold ${settled ? 'text-[var(--text-muted)]' : 'text-ink'}`}>{name}</span>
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

        {showToggle ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onTake}
            aria-pressed={takenToday}
            aria-label={takenToday ? `تم أخذ ${name}` : `تأكيد أخذ ${name}`}
            className={`dr-press dr-press--chip inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border ${
              takenToday
                ? 'border-[var(--dr-aqua)]/60 bg-[var(--dr-aqua)]/20 text-[var(--dr-ink-on-wash)]'
                : 'border-hairline bg-ink/5 text-ink'
            }`}
          >
            <Check className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : badgeState === 'due' ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onTake}
            aria-label={`تأكيد أخذ ${name}`}
            className="dr-press dr-press--chip inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-[var(--dr-aqua)] px-4 text-sm font-semibold text-on-accent sun:bg-[var(--dr-aqua-strong)] cursor-pointer"
          >
            تم
          </button>
        ) : null}
      </m.div>

    </div>
  );
}
