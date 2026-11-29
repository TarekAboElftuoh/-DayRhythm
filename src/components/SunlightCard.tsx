import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, Clock } from 'lucide-react';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import type { SunlightSessionId } from '../types/dayrhythm';
import { getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { FluentEmoji } from './FluentEmoji';

interface SunlightCardProps {
  sessions: ComputedSunlightSession[];
  enabled: boolean;
  activeTimeZone: string;
  cardSurface: string;
  onSnooze: (id: SunlightSessionId) => void;
  onSessionEnd?: (id: SunlightSessionId) => void;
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
  onSnooze,
  onSessionEnd,
}) => {
  const [nowSec, setNowSec] = useState<number>(() =>
    getNowSecondsInTimeZone(activeTimeZone)
  );
  const endedSessionKeyRef = useRef<string>('');

  useEffect(() => {
    setNowSec(getNowSecondsInTimeZone(activeTimeZone));
    const timer = window.setInterval(() => {
      setNowSec(getNowSecondsInTimeZone(activeTimeZone));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeTimeZone]);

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

  useEffect(() => {
    if (!currentSession || !isActive || currentSession.isCloudBlocked) return;
    if (remainingSec === 0) {
      const key = `${currentSession.id}:${currentSession.endMinutes}`;
      if (endedSessionKeyRef.current !== key) {
        endedSessionKeyRef.current = key;
        onSessionEnd?.(currentSession.id);
      }
    }
  }, [currentSession, isActive, remainingSec, onSessionEnd]);

  if (!enabled || !currentSession) {
    return null;
  }

  return (
    <section
      dir="rtl"
      aria-label="الأشعة المفيدة"
      className={`rounded-2xl border px-3.5 py-3 transition-colors ${cardSurface}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FluentEmoji emoji={currentSession.emoji} size={18} className="shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-sm font-bold text-white truncate leading-tight">
                {currentSession.labelAr}
              </h2>
              {isActive && !currentSession.isCloudBlocked && (
                <span className="inline-flex items-center rounded-full border border-emerald-400/35 bg-emerald-400/12 px-1.5 py-px text-xs font-semibold text-emerald-300 leading-tight">
                  الآن
                </span>
              )}
            </div>
            {currentSession.isCloudBlocked ? (
              <div className="flex items-center gap-1 mt-0.5 text-xs text-zinc-500">
                <Cloud strokeWidth={1.75} className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{isActive ? 'غيوم كثيفة' : 'توقع غيوم'}</span>
              </div>
            ) : (
              <p className="text-xs text-zinc-500 mt-0.5 truncate">{currentSession.descAr}</p>
            )}
          </div>
        </div>

        <div className="shrink-0 text-start">
          <div
            className={`font-mono-tabular text-base font-bold tracking-tight flex items-center gap-1 ${
              currentSession.isCloudBlocked
                ? 'text-zinc-500'
                : isActive
                  ? 'text-emerald-300'
                  : 'text-[var(--dr-aqua)]'
            }`}
            aria-label={isActive ? 'الوقت المتبقي للجلسة' : 'الوقت المتبقي لبداية الجلسة'}
          >
            <Clock strokeWidth={1.75} className="w-3 h-3 opacity-60" aria-hidden="true" />
            <span>{formatCountdown(remainingSec)}</span>
          </div>
          <div className="text-xs text-zinc-600 font-mono-tabular text-start leading-tight">
            {isActive ? 'للانتهاء' : 'يبدأ خلال'}
          </div>
        </div>
      </div>
    </section>
  );
};
