import React from 'react';
import { hoursLabel } from './dailyCapacity';

export const CapacityPill: React.FC<{ plannedMin: number; ceilingHours: number }> = ({ plannedMin, ceilingHours }) => {
  const ceilingMin = ceilingHours * 60;
  const over = plannedMin > ceilingMin;
  const pct = Math.min(100, Math.round((plannedMin / ceilingMin) * 100));
  const text = `${hoursLabel(plannedMin)} من ${hoursLabel(ceilingMin)}`;
  return (
    <div dir="rtl" className="px-1 space-y-1">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-zinc-400">ساعات اليوم المخططة</span>
        <bdi dir="rtl" className="font-mono-tabular text-zinc-300">{text}</bdi>
      </div>
      <div
        role="meter"
        aria-label="ساعات اليوم المخططة"
        aria-valuemin={0}
        aria-valuemax={ceilingMin}
        aria-valuenow={Math.min(plannedMin, ceilingMin)}
        aria-valuetext={text}
        className="h-1 rounded-full bg-white/10 overflow-hidden"
      >
        <div
          className={`h-full rounded-full ${over ? 'bg-amber-400' : 'bg-[var(--dr-aqua)]'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {over && <p className="text-xs text-amber-300">يومك ممتلئ أكثر من سقفك. يمكن تأجيل شيء بهدوء.</p>}
    </div>
  );
};
