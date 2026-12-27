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

describe('Bug B — Android native notification + alarm screen name guards', () => {
  it('itemName delegates to the AlertNames key that strips emoji, VS16, tags and clock tails', () => {
    expect(readJava('LiveStatusText.java')).toMatch(/static String itemName\(String text\)[\s\S]*AlertNames\.key\(text\)/);
    const names = readJava('AlertNames.java');
    for (const part of ['\\uFE0F', 'التالي', 'الآن', 'منبه', 'جرعة', 'CLOCK_TAIL', 'NON_WORD', 'toLowerCase']) {
      expect(names).toContain(part);
    }
  });

  it('ongoing notification hides a next line that repeats the current item and echoing notes', () => {
    const src = readJava('LiveStatusNotificationBuilder.java');
    expect(src).toContain('itemName(nextUp).equalsIgnoreCase(itemName(cleanSched))');
    expect(src).toContain('AlertNames.withoutEcho(');
    expect(src).not.toMatch(/setContentText\(titleLine\)/);
  });

  it('ScheduleAdvancer skips after-candidates with the same item name even under another id', () => {
    const src = readJava('ScheduleAdvancer.java');
    expect(src).toContain('itemName(primary.optString("title", ""))');
    expect(src).toContain('!name.equalsIgnoreCase(itemName(item.optString("title", "")))');
  });

  it('alarm notification and alarm screen skip the same name in body, label and next line', () => {
    const notifier = readJava('AlarmNotifier.java');
    expect(notifier).toContain('AlertNames.withoutEcho(body, displayTitle)');
    expect(notifier).toContain('findNextScheduledSummary(context, alarmId, occurrenceKey, displayTitle)');
    expect(notifier).toContain('name.equalsIgnoreCase(LiveStatusText.itemName(nextTitle))');
    const screen = readJava('AlarmScreenViewBuilder.java');
    expect(screen).toContain('AlertNames.within(sourceLabel, cleanTitle)');
    expect(screen).toContain('AlertNames.withoutEcho(body, cleanTitle)');
    expect(screen).toContain('findNextScheduledSummary(activity, alarmId, title)');
  });

  it('every touched Java file stays within 240 lines', () => {
    for (const f of ['AlertNames', 'LiveStatusText', 'LiveStatusNotificationBuilder', 'ScheduleAdvancer', 'AlarmNotifier', 'AlarmScreenViewBuilder']) {
      expect(readJava(`${f}.java`).split('\n').length).toBeLessThanOrEqual(240);
    }
  });
});
