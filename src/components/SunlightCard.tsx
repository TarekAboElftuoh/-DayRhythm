import React, { useCallback, useMemo } from 'react';
import { Cloud, Clock } from 'lucide-react';
import { FluentEmoji } from './FluentEmoji';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { useVisibleTick } from '../hooks/useVisibleTick';

interface SunlightCardProps {
  sessions: ComputedSunlightSession[];
  enabled: boolean;
  activeTimeZone: string;
  cardSurface: string;
}

function getNowSecondsInTimeZone(timeZone: string): number {
  const mins = getNowMinutesInTimeZone(timeZone);
  const secs = new Date().getSeconds();
  return mins * 60 + secs;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export const SunlightCard: React.FC<SunlightCardProps> = ({
  sessions,
  enabled,
  activeTimeZone,
  cardSurface,
}) => {
  const readSecond = useCallback(() => getNowSecondsInTimeZone(activeTimeZone), [activeTimeZone]);
  const nowSec = useVisibleTick(readSecond, 1000, { enabled });

  const currentSession = useMemo(() => {
    if (!enabled) return null;
    const enabledSessions = sessions.filter((s) => s.enabled);
    if (enabledSessions.length === 0) return null;
    const next = enabledSessions.find((s) => nowSec < s.endMinutes * 60) ?? null;
    // Hide overnight: suppress until the first upcoming session's alert window
    if (next && nowSec < next.alertMinutes * 60) return null;
    return next;
  }, [enabled, sessions, nowSec]);

  const isActive = Boolean(
    currentSession &&
      nowSec >= currentSession.startMinutes * 60 &&
      nowSec < currentSession.endMinutes * 60
  );

  const remainingSec = useMemo(() => {
    if (!currentSession) return 0;
    const targetSec = isActive
      ? currentSession.endMinutes * 60
      : currentSession.startMinutes * 60;
    return Math.max(0, targetSec - nowSec);
  }, [currentSession, isActive, nowSec]);

  if (!enabled || !currentSession) {
    return null;
  }

  return (
    <section
      dir="rtl"
      aria-label="الأشعة المفيدة"
      className={`rounded-2xl border px-4 py-3 transition-colors ${cardSurface}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FluentEmoji emoji={currentSession.emoji} size={18} className="shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate leading-tight">
                {currentSession.labelAr}
              </h2>
              {isActive && !currentSession.isCloudBlocked && (
                <span className="inline-flex items-center rounded-full border border-[var(--dr-success)]/35 bg-[var(--dr-success)]/10 px-2 text-[13px] font-semibold text-[var(--dr-success)] leading-tight">
                  الآن
                </span>
              )}
            </div>
            {currentSession.isCloudBlocked ? (
              <div className="flex items-center gap-1 mt-1 text-[13px] text-[var(--text-muted)]">
                <Cloud strokeWidth={1.75} className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isActive ? 'غيوم كثيفة' : 'غيوم متوقعة'}</span>
              </div>
            ) : (
              <p className="text-[13px] text-[var(--text-muted)] mt-1 truncate">{currentSession.descAr}</p>
            )}
          </div>
        </div>

        <div className="shrink-0 text-start">
          <div
            className={`font-mono-tabular text-base font-semibold flex items-center gap-1 ${
              currentSession.isCloudBlocked
                ? 'text-[var(--text-muted)]'
                : isActive
                  ? 'text-[var(--dr-success)]'
                  : 'text-[var(--dr-aqua)]'
            }`}
            aria-label={isActive ? 'الوقت المتبقي للجلسة' : 'الوقت المتبقي لبداية الجلسة'}
          >
            <Clock strokeWidth={1.75} className="w-4 h-4 opacity-60" aria-hidden="true" />
            <bdi dir="ltr">{formatCountdown(remainingSec)}</bdi>
          </div>
          <div className="text-[13px] text-[var(--text-muted)] font-mono-tabular text-start leading-tight">
            {isActive ? 'حتى النهاية' : 'حتى البداية'}
          </div>
        </div>
      </div>
    </section>
  );
};
