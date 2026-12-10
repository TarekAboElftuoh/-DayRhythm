import { describe, expect, it } from 'vitest';
import { buildCalendarAndTaskAlarms } from './calendarHabitAlarms';
import { input, sunBlock } from '../exactAlarmTestFixtures';

describe('calendar notification labels', () => {
  const block = { ...sunBlock, id: 'event_x', startMin: 600, categoryAr: '🗓️ موعد الفريق' };
  const alarmsFor = (description: string) => buildCalendarAndTaskAlarms(input({
    liveBlocks: [{ ...block, description }],
  }), {
    nowMs: 0, todayW: 4, snoozeMinutes: 5,
    msForMinuteToday: (minute) => minute * 60_000, isSilencedAt: () => false,
  }).alarms;

  it.each(['موعد الفريق', 'موعد الفريق ثم نقاش', '🗓️ موعد الفريق ثم نقاش'])(
    'uses the title emoji once and suppresses repeated descriptions (%s)',
    (description) => {
      const [alarm] = alarmsFor(description);
      expect(alarm.title).toBe('🗓️ موعد الفريق');
      expect(alarm.body).not.toContain('موعد الفريق');
    }
  );

  it('keeps independent description text', () => {
    expect(alarmsFor('📝 جدول الأعمال')[0].body).toContain('📝 جدول الأعمال');
  });
});
