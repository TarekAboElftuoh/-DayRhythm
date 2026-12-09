import React from 'react';
import { Skeleton } from '../ui/Skeleton';

export const ChartLoadingFallback = () => <Skeleton className="mt-3 h-40" lines={0} />;

export function formatDurationLabel(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  if (safe === 0) return 'بدون مدة';
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h > 0 && m > 0) return `${h} س ${m} د`;
  if (h > 0) return `${h} ساعة`;
  return `${m} دقيقة`;
}

export function formatCairoDayHeading(dateIso: string): string {
  const dt = new Date(`${dateIso}T12:00:00Z`);
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(dt);
}

export function formatSecClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
