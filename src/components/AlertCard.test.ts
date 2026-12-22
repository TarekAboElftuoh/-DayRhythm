import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AlertCard } from './AlertCard';
import { buildUnlockedNativeAlertItem, resolveAlertPrimaryAction } from './mobileAlertModel';
import type { PersistentAlertItem } from './PersistentAlertOverlay';

const JAVA_DIR = path.resolve(process.cwd(), 'native/android-webkit/app/src/main/java/app/dayrhythm/mobile');
const readJava = (name: string) => fs.readFileSync(path.join(JAVA_DIR, name), 'utf8');

function makeAlert(over: Partial<PersistentAlertItem> = {}): PersistentAlertItem {
  return {
    id: 'water_3_2026-12-15_600',
    occurrenceKey: 'water_3_2026-12-15_600',
    emoji: '💧',
    title: 'كوب ماء #3 من 8',
    description: 'موعد شرب 250 مل',
    sourceLabel: 'ترطيب يومي',
    time12h: '10:00 ص',
    category: 'water',
    isHydration: true,
    createdAtMs: 1_765_800_000_000,
    durationMs: 60_000,
    ...over,
  };
}

describe('Mobile unlocked-screen AlertCard & model (Commit 2)', () => {
  it('renders live Glass Dashboard surfaces, Formal Arabic RTL, western digits <bdi>, and >=44px targets', () => {
    const html = renderToStaticMarkup(
      createElement(AlertCard, {
        data: {
          title: 'كوب ماء #3 من 8',
          emoji: '💧',
          description: 'موعد شرب 250 مل',
          sourceLabel: 'ترطيب يومي',
          time12h: '10:00 ص',
          isWater: true,
        },
        progressPct: 75,
        countdownText: '00:45',
        queuedCount: 2,
        snoozeMinutes: 5,
        doneLabel: 'شربت كوبًا من الماء',
        onDone: vi.fn(),
        onSnooze: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    expect(html).toContain('dir="rtl"');
    expect(html).toContain('role="alert"');
    expect(html).toContain('glass-elevated');
    expect(html).toContain('glass-card');
    expect(html).toContain('min-h-[44px]');
    expect(html).toContain('<bdi dir="ltr"');
    expect(html).toContain('<bdi dir="ltr">10:00</bdi> ص');
    expect(html).toContain('00:45');
    expect(html).toContain('+2');
    expect(html).toContain('شربت كوبًا من الماء');
    expect(html).toContain('تأجيل 5 دقائق');
    expect(html).toContain('aria-label="إغلاق التنبيه"');
    expect(html).not.toContain('backdrop-blur');
    expect(html).not.toContain('transition-all');
    expect(html).not.toContain('active:scale-');
  });

  it('disables all action buttons and marks aria-busy when single-fire lock is engaged', () => {
    const html = renderToStaticMarkup(
      createElement(AlertCard, {
        data: {
          title: 'قراءة يومية',
          emoji: '📖',
          sourceLabel: 'عادات اليوم',
          time12h: '09:00 ص',
        },
        doneLabel: 'تم',
        disabled: true,
        onDone: vi.fn(),
        onSnooze: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    expect(html).toContain('aria-busy="true"');
    const disabledCount = (html.match(/\bdisabled=""/g) ?? []).length;
    expect(disabledCount).toBe(3); // close + done + snooze all locked
  });

  it('hides snooze button on prayer/adhan alerts', () => {
    const html = renderToStaticMarkup(
      createElement(AlertCard, {
        data: {
          title: 'أذان العصر',
          emoji: '🕌',
          sourceLabel: 'مواقيت الصلاة',
          time12h: '3:15 م',
          isAdhan: true,
        },
        doneLabel: 'إيقاف التنبيه',
        onDone: vi.fn(),
        onSnooze: vi.fn(),
      }),
    );

    expect(html).not.toContain('تأجيل');
    expect(html).toContain('إيقاف التنبيه');
  });

  it('resolves Formal Arabic primary labels without raw hex overrides', () => {
    expect(resolveAlertPrimaryAction(makeAlert(), false)).toEqual({
      canComplete: true, label: 'شربت كوبًا من الماء', iconKind: 'water',
    });
    expect(resolveAlertPrimaryAction(makeAlert({ isWakeElectrolyte: true }), false)).toEqual({
      canComplete: true, label: 'شربت الماء', iconKind: 'water',
    });
    expect(resolveAlertPrimaryAction(makeAlert({ category: 'medication', isHydration: false, medicationId: 'm1' }), false)).toEqual({
      canComplete: true, label: 'تناولت الجرعة', iconKind: 'med',
    });
    expect(resolveAlertPrimaryAction(makeAlert({ category: 'walk_health', isHydration: false, habitId: 'h1' }), false)).toEqual({
      canComplete: true, label: 'تم', iconKind: 'done',
    });
    expect(resolveAlertPrimaryAction(makeAlert({ category: 'prayer', isHydration: false }), true)).toEqual({
      canComplete: false, label: 'إيقاف التنبيه', iconKind: 'stop',
    });
  });

  it('maps Android unlocked foreground alarm payloads cleanly into PersistentAlertItem', () => {
    const item = buildUnlockedNativeAlertItem({
      alarmId: 'habit_2026-12-15_h1_540',
      occurrenceKey: 'habit_h1_2026-12-15_540',
      kind: 'habit',
      title: '🏃 مشي صباحي',
      body: 'حان وقت عادتك · 9:00 ص (20 د)',
      habitId: 'h1',
      sourceLabel: 'عادات اليوم',
      soundFamily: 'habit_done',
    }, 'Africa/Cairo');

    expect(item.id).toBe('habit_h1_2026-12-15_540');
    expect(item.occurrenceKey).toBe('habit_h1_2026-12-15_540');
    expect(item.category).toBe('walk_health');
    expect(item.habitId).toBe('h1');
    expect(item.title).toBe('مشي صباحي');
    expect(item.sourceLabel).toBe('عادات اليوم');
  });

  it('enforces single-fire latch, reduced-motion safety, and Android unlocked heads-up contracts', () => {
    const overlaySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PersistentAlertOverlay.tsx'), 'utf8');
    expect(overlaySrc).toContain('useReducedMotion');
    expect(overlaySrc).toContain('claimSingleAction');
    expect(overlaySrc).not.toContain('bg-[#38BDF8]');
    expect(overlaySrc).not.toContain('bg-[#FB7185]');
    expect(overlaySrc).not.toContain('bg-[#FBBF24]');

    const notifier = readJava('AlarmNotifier.java');
    const screen = readJava('AlarmScreen.java');
    const pipeline = readJava('AlarmFirePipeline.java');
    expect(notifier).toContain('LiveStatusText.formatClock12hWestern');
    expect(notifier).toContain('if (isPrayer)');
    expect(screen).toContain('dayrhythm:native-alert-fired');
    expect(pipeline).toContain('AlarmScreen.deliverToForegroundWebView');
  });
});

describe('AlertCard label equals title', () => {
  it('shows the Suhoor name once', () => {
    const html = renderToStaticMarkup(
      createElement(AlertCard, {
        data: { title: 'منبه السحور', emoji: '🌙', sourceLabel: 'منبه السحور', time12h: '03:30 ص' },
        snoozeMinutes: 5, doneLabel: 'تم', onDone: vi.fn(), onSnooze: vi.fn(), onClose: vi.fn(),
      }),
    );
    expect(html.split('منبه السحور')).toHaveLength(2);
  });
});

describe('AlertCard decorated duplicates', () => {
  const render = (data: Record<string, unknown>) => renderToStaticMarkup(createElement(AlertCard, {
    data: { sourceLabel: 'مواقيت', time12h: '03:30 ص', ...data } as never,
    snoozeMinutes: 5, doneLabel: 'تم', onDone: vi.fn(), onSnooze: vi.fn(), onClose: vi.fn(),
  }));
  it('hides a body that only repeats the title with emoji or clock', () => {
    const html = render({ title: 'المشي', description: '🚶 المشي (06:00 م)' });
    expect(html.split('المشي')).toHaveLength(2);
  });
  it('hides a chip equal to the title after emoji strip', () => {
    const html = render({ title: 'منبه السحور', sourceLabel: '🌙 منبه السحور' });
    expect(html.split('منبه السحور')).toHaveLength(2);
  });
  it('Android alarm screen and notification skip a body repeating the title', () => {
    // Contract moved to AlertNames.withoutEcho (also drops "name · clock" lines), a superset of the old itemName(body) check.
    expect(readJava('AlarmScreenViewBuilder.java')).toContain('AlertNames.withoutEcho(body, cleanTitle)');
    expect(readJava('AlarmNotifier.java')).toContain('AlertNames.withoutEcho(body, displayTitle)');
  });
});

describe('AlertCardLarge duplicates', () => {
  it('draws a repeated body once', () => {
    const html = renderToStaticMarkup(createElement(AlertCard, {
      size: 'large',
      data: { title: 'المشي', description: '🚶 المشي', sourceLabel: 'x', time12h: '06:00 م' },
      doneLabel: 'تم', onDone: vi.fn(), onClose: vi.fn(),
    } as never));
    expect(html.split('المشي')).toHaveLength(2);
  });
});
