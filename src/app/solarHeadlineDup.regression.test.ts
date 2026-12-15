import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { buildExactAlarms } from './buildExactAlarms';
import { input } from './exactAlarmTestFixtures';

vi.mock('../engines/trueClock', () => ({ trueNowMs: () => Date.UTC(2026, 0, 1, 0, 0, 0) }));

const JAVA_DIR = path.resolve(process.cwd(), 'native/android-webkit/app/src/main/java/app/dayrhythm/mobile');
const readJava = (name: string) => fs.readFileSync(path.join(JAVA_DIR, name), 'utf8');
const TITLE = 'ابدأ الشمس الحمراء الآن';

describe('Red Sun ongoing notification headline: title once, never "<X> <X>"', () => {
  it('web payload carries the red-sun start title exactly once', () => {
    const starts = buildExactAlarms(input({})).filter((a) => a.id.includes('sunlight_start') && a.title.includes('الشمس الحمراء'));
    for (const a of starts) {
      expect(a.title.split(TITLE).length - 1).toBeLessThanOrEqual(1);
      expect(a.title).not.toMatch(/(ابدأ.*الآن)\s*\1/);
    }
  });

  it('ScheduleAdvancer stores only the emoji prefix as schedEmoji, not the whole title', () => {
    const src = readJava('ScheduleAdvancer.java');
    expect(src).toContain('emojiPrefixOnly(sRawTitle)');
    expect(src).not.toMatch(/resolveScheduleEmojiPair\(sanitizeEmojis\(sRawTitle,/);
  });

  it('notification builder strips any text from the emoji slot before joining with the title', () => {
    expect(readJava('LiveStatusNotificationBuilder.java')).toMatch(/emojiPrefixOnly\(resolveScheduleEmojiPair\(s\.schedEmoji, cleanSched\)\)/);
  });

  it('emojiPrefixOnly keeps emoji, drops the first letter/digit onward', () => {
    const src = readJava('LiveStatusText.java');
    const body = src.slice(src.indexOf('static String emojiPrefixOnly'));
    expect(body).toContain('Character.isLetterOrDigit(cp)');
    expect(body.slice(0, 400)).toContain('text.substring(0, i).trim()');
  });

  it('touched Java files stay within 240 lines', () => {
    for (const f of ['ScheduleAdvancer.java', 'LiveStatusText.java', 'LiveStatusNotificationBuilder.java']) {
      expect(readJava(f).split('\n').length).toBeLessThanOrEqual(240);
    }
  });
});
