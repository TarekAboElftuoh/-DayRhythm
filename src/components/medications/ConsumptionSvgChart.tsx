import React from 'react';
import { createPortal } from 'react-dom';
import { ConsumptionTooltip, type DayConsumptionPoint } from './chartHelpers';

export const ConsumptionSvgChart: React.FC<{
  series: DayConsumptionPoint[];
  hoveredIdx: number | null;
  setHoveredIdx: (idx: number | null) => void;
}> = ({ series, hoveredIdx, setHoveredIdx }) => {
  const anchorName = '--consumption-' + React.useId().replace(/[^a-z0-9-]/gi, '');
  return (
    <>
      {/* Pure SVG 14-Day Consumption & Rolling Trend Chart */}
      
        <div className="h-[175px] w-full relative" style={{ anchorName }} dir="ltr" onMouseLeave={() => setHoveredIdx(null)}>
          {hoveredIdx !== null && series[hoveredIdx] && typeof document !== 'undefined' && createPortal(
            <div className="fixed z-50 pointer-events-none mt-1 ms-2" dir="ltr" style={{ positionAnchor: anchorName, top: 'anchor(top)', left: 'anchor(left)' }}>
              <ConsumptionTooltip point={series[hoveredIdx]} />
            </div>,
            document.body,
          )}
          {(() => {
            const maxY = Math.max(
              2,
              ...series.map((s) => Math.max(s.taken, Math.ceil(s.trend7d)))
            );
            const plotLeft = 28;
            const plotRight = 408;
            const step = (plotRight - plotLeft) / Math.max(1, series.length);
            const barW = Math.min(15, step * 0.5);

            return (
              <svg viewBox="0 0 420 172" className="w-full h-full overflow-visible" preserveAspectRatio="xMidYMid meet">
                {[0, 0.5, 1].map((ratio, idx) => {
                  const y = 144 - ratio * 124;
                  const val = Math.round(ratio * maxY);
                  return (
                    <g key={idx}>
                      <line
                        x1={plotLeft}
                        x2={plotRight}
                        y1={y}
                        y2={y}
                        stroke="var(--border-subtle)"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        strokeWidth={1}
                      />
                      <text x={22} y={y + 3} textAnchor="end" fill="var(--text-muted)" fontSize={12}>
                        {val}
                      </text>
                    </g>
                  );
                })}

                {series.map((entry, idx) => {
                  const cx = plotLeft + step * idx + step / 2;
                  const isActive = entry.taken > 0;
                  const barH = isActive ? Math.max(6, (entry.taken / maxY) * 124) : 4;
                  const fullHit = entry.scheduled > 0 && entry.taken >= entry.scheduled;
                  const fill = !isActive
                    ? 'var(--border-locked)'
                    : fullHit
                      ? 'var(--status-success)'
                      : 'var(--accent-primary)';
                  const opacity = !isActive ? 1 : entry.isToday ? 1 : 0.78;
                  const showLabel = idx % 3 === 0 || idx === series.length - 1;
                  return (
                    <g
                      key={entry.dateIso}
                      className="cursor-pointer outline-none"
                      tabIndex={0}
                      role="button"
                      aria-label={`${entry.fullDateAr}: ${entry.taken} من ${entry.scheduled}`}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onFocus={() => setHoveredIdx(idx)}
                      onBlur={() => setHoveredIdx(null)}
                      onClick={() => setHoveredIdx(hoveredIdx === idx ? null : idx)}
                    >
                      {hoveredIdx === idx && (
                        <rect x={cx - step * 0.48} y={14} width={step * 0.96} height={130} style={{ fill: 'var(--dr-aqua)', fillOpacity: 0.07 }} rx={4} />
                      )}
                      <rect
                        x={cx - barW / 2}
                        y={144 - barH}
                        width={barW}
                        height={barH}
                        rx={isActive ? 4 : 2}
                        fill={fill}
                        fillOpacity={opacity}
                      />
                      {entry.isToday && (
                        <circle cx={cx} cy={149} r={2} fill="var(--accent-primary)" />
                      )}
                      {showLabel && (
                        <text
                          x={cx}
                          y={163}
                          textAnchor="middle"
                          fill={entry.isToday ? 'var(--accent-primary)' : 'var(--text-muted)'}
                          fontWeight={entry.isToday ? 700 : 400}
                          fontSize={12}
                        >
                          {entry.shortLabel}
                        </text>
                      )}
                    </g>
                  );
                })}

                {series.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="var(--accent-primary)"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={series
                      .map((entry, idx) => {
                        const cx = plotLeft + step * idx + step / 2;
                        const cy = 144 - (entry.trend7d / maxY) * 124;
                        return `${cx.toFixed(1)},${cy.toFixed(1)}`;
                      })
                      .join(' ')}
                  />
                )}
                {hoveredIdx !== null && series[hoveredIdx] && (
                  <circle
                    cx={plotLeft + step * hoveredIdx + step / 2}
                    cy={144 - (series[hoveredIdx].trend7d / maxY) * 124}
                    r={3.5}
                    fill="var(--accent-primary)"
                    stroke="var(--bg-surface)"
                    strokeWidth={1.5}
                  />
                )}
              </svg>
            );
          })()}
        </div>
    </>
  );
};
