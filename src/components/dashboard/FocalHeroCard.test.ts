import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FocalHeroCard, type FocalHeroCardProps } from './FocalHeroCard';
import type { PomodoroState, ScheduleBlock } from '../../types/dayrhythm';

const idlePomodoro: PomodoroState = {
  phase: 'focus',
  presetMinutes: 25,
  remainingSeconds: 1500,
  totalSeconds: 1500,
  isRunning: false,
  completedCycles: 0,
};

const sampleBlock: ScheduleBlock = {
  id: 'sun_uvb',
  emojiPair: '☀️ 💧',
  categoryAr: 'وقت الشمس',
  startMin: 660,
  durationMin: 20,
  minDurationMin: 15,
  isAnchor: true,
  travelGroup: 'C_PORTABLE',
  canShiftEvening: false,
  completed: false,
  deleted: false,
  source: 'offline',
};

function makeProps(overrides: Partial<FocalHeroCardProps> = {}): FocalHeroCardProps {
  return {
    language: 'ar',
    prayers: [],
    pomodoro: idlePomodoro,
    onOpenPomodoro: () => {},
    calendarConnected: true,
    activeTimeZone: 'Asia/Riyadh',
    setConfirmHeroCompleteId: () => {},
    nowMinutes: 640,
    nextAlarmBlock: sampleBlock,
    nextObligatoryPrayerId: null,
    isNextBlockHappeningNow: false,
    nextAlarmDisplay: { title: 'وقت الشمس', detail: '' },
    guestNextPrayer: null,
    heroProgressPct: 25,
    ...overrides,
  };
}

describe('FocalHeroCard (Wave 1 Lane A: P4 + P3)', () => {
  it('places both 32px emojis after the text column and omits empty detail line', () => {
    const html = renderToStaticMarkup(React.createElement(FocalHeroCard, makeProps()));

    expect(html).not.toContain('min-h-5');
    expect(html).toContain('width="32"');
    expect(html).toContain('height="32"');
    const titleIdx = html.indexOf('وقت الشمس');
    const emojiIdx = html.indexOf('width="32"');
    expect(titleIdx).toBeGreaterThan(-1);
    expect(emojiIdx).toBeGreaterThan(titleIdx);
    expect(html.match(/width="32"/g)?.length).toBe(2);
  });

  it('renders detail line only when detail text is non-empty', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        FocalHeroCard,
        makeProps({ nextAlarmDisplay: { title: 'وقت الشمس', detail: 'أشعة UVB لفيتامين د' } }),
      ),
    );
    expect(html).toContain('أشعة UVB لفيتامين د');
  });

  it('mutes the Up Next label while keeping Now in aqua (P3)', () => {
    const nextHtml = renderToStaticMarkup(React.createElement(FocalHeroCard, makeProps()));
    expect(nextHtml).toContain('text-[var(--text-muted)]">القادم</p>');

    const nowHtml = renderToStaticMarkup(
      React.createElement(FocalHeroCard, makeProps({ isNextBlockHappeningNow: true })),
    );
    expect(nowHtml).toContain('text-[var(--dr-aqua)]">الآن</p>');
  });

  it('keeps ContextBar map pin muted (P3)', () => {
    const src = fs.readFileSync(path.join(import.meta.dirname, 'ContextBar.tsx'), 'utf8');
    expect(src).toContain('<MapPin strokeWidth={1.75} className="w-4 h-4 text-[var(--text-muted)]"');
  });
});
