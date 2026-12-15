import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildExactAlarms } from './buildExactAlarms';
import type { DynamicHabit } from '../types/dayrhythm';
import { habit, input } from './exactAlarmTestFixtures';

vi.mock('../engines/trueClock', () => ({ trueNowMs: () => Date.UTC(2026, 0, 1, 0, 0, 0) }));

const JAVA_DIR = path.resolve(process.cwd(), 'native/android-webkit/app/src/main/java/app/dayrhythm/mobile');
const readJava = (name: string) => fs.readFileSync(path.join(JAVA_DIR, name), 'utf8');

describe('Bug B — one item name per minute', () => {
  it('keeps one alarm for two same-name habits at the same minute with different ids', () => {
    const a = { ...habit, id: 'h_walk_a', anchor: 'duha', fixedTime24: '09:00' } as DynamicHabit;
    const b = { ...habit, id: 'h_walk_b', anchor: 'duha', fixedTime24: '09:00' } as DynamicHabit;
    const walks = buildExactAlarms(input({ habits: [a, b] })).filter((x) => x.id.startsWith('habit_'));
    expect(walks).toHaveLength(1);
  });

  it('keeps both when the same name is at different minutes', () => {
    const a = { ...habit, id: 'h_walk_a', anchor: 'duha', fixedTime24: '09:00' } as DynamicHabit;
    const b = { ...habit, id: 'h_walk_b', anchor: 'duha', fixedTime24: '09:30' } as DynamicHabit;
    expect(buildExactAlarms(input({ habits: [a, b] })).filter((x) => x.id.startsWith('habit_'))).toHaveLength(2);
  });

  it('Android surfaces compare names with the shared itemName() helper', () => {
    expect(readJava('LiveStatusText.java')).toContain('static String itemName(String text)');
    expect(readJava('LiveStatusNotificationBuilder.java')).toContain('itemName(');
    expect(readJava('ScheduleAdvancer.java')).toContain('itemName(');
    expect(readJava('AlarmNotifier.java')).toContain('LiveStatusText.itemName(');
    expect(readJava('AlarmScreenViewBuilder.java')).toContain('AlarmNotifier.findNextScheduledSummary(activity, alarmId, title)');
    expect(readJava('AlarmScreenViewBuilder.java')).toContain('cleanTitle.contains(sourceLabel)');
  });
});

describe('Bug B — same name one minute apart', () => {
  it('drops a duplicate-source habit shifted by one minute but keeps two minutes apart', () => {
    const mk = (id: string, t: string) => ({ ...habit, id, anchor: 'duha', fixedTime24: t }) as DynamicHabit;
    const near = buildExactAlarms(input({ habits: [mk('h_a', '09:00'), mk('h_b', '09:01')] })).filter((x) => x.id.startsWith('habit_'));
    expect(near).toHaveLength(1);
    const far = buildExactAlarms(input({ habits: [mk('h_a', '09:00'), mk('h_b', '09:02')] })).filter((x) => x.id.startsWith('habit_'));
    expect(far).toHaveLength(2);
  });
});
