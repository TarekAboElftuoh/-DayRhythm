import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../../engines/rhythm/constants';
import { checkLiveBlockReminders } from './blockTaskHabitCheckers';
import { checkWakeReminder } from './prayerSolarCheckers';
import { checkSleepReminder, checkSuhoorReminder } from './sleepSuhoorCheckers';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

const ctx: ReminderCheckCtx = { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true };

const params = (plan: Record<string, unknown> = {}, over: Record<string, unknown> = {}) => {
  const triggerTaskAlert = vi.fn(() => true);
  const p = {
    quietMode: 'normal',
    activeSanctuary: { type: 'sleep' },
    lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true, suhoorLeadMinutes: 45 },
    prayers: [{ id: 'fajr', adhanMinutes: 300 }],
    dailyRhythmPlan: { bedtimeMin: 1290, dayStartMin: 285, isFastingToday: false, suhoorStartMin: null, ...plan },
    firedReminderKeysRef: { current: new Set<string>() },
    triggerTaskAlert,
    ...over,
  } as unknown as UseRemindersEffectParams;
  return { p, triggerTaskAlert };
};

describe('sleep reminder', () => {
  it('fires once at bedtime through the sleep sanctuary', () => {
    const { p, triggerTaskAlert } = params();
    checkSleepReminder(p, ctx);
    checkSleepReminder(p, ctx);
    expect(triggerTaskAlert).toHaveBeenCalledTimes(1);
    expect(triggerTaskAlert).toHaveBeenCalledWith('😴', 'sleep_suhoor', expect.objectContaining({
      bypassSanctuary: true, blockId: 'sleep_alarm', occurrenceKey: 'sleep_2026-01-01_1290',
    }));
  });

  it('still fires under full mute, without breaking through a meeting or prayer', () => {
    const muted = params({}, { quietMode: 'silent_all', activeSanctuary: { type: 'meeting' } });
    checkSleepReminder(muted.p, ctx);
    expect(muted.triggerTaskAlert).toHaveBeenCalledWith('😴', 'sleep_suhoor', expect.objectContaining({ bypassSanctuary: false }));
    for (const type of ['meeting', 'prayer']) {
      const quiet = params({}, { activeSanctuary: { type } });
      checkSleepReminder(quiet.p, ctx);
      expect(quiet.triggerTaskAlert).toHaveBeenCalledWith('😴', 'sleep_suhoor', expect.objectContaining({ bypassSanctuary: false }));
    }
  });
});

describe('suhoor reminder', () => {
  it('fires at suhoor start only on fasting days', () => {
    const off = params();
    checkSuhoorReminder(off.p, ctx);
    expect(off.triggerTaskAlert).not.toHaveBeenCalled();
    const on = params({ isFastingToday: true, todaySuhoorStartMin: 240 });
    checkSuhoorReminder(on.p, ctx);
    expect(on.triggerTaskAlert).toHaveBeenCalledWith('⏰', 'general', expect.objectContaining({
      bypassSanctuary: true, occurrenceKey: 'suhoor_2026-01-01_240',
    }));
  });

  it('leaves the minute to the combined wake card, unless the wake alarm is off', () => {
    const combined = params({ isFastingToday: true, dayStartMin: 255 });
    checkSuhoorReminder(combined.p, ctx);
    expect(combined.triggerTaskAlert).not.toHaveBeenCalled();
    checkWakeReminder(combined.p, ctx);
    expect(combined.triggerTaskAlert).toHaveBeenCalledWith('⏰', 'general', expect.objectContaining({
      displayTitle: 'منبه الاستيقاظ والسحور', blockId: 'wake_alarm', bypassSanctuary: true,
    }));
    const noWake = params({ isFastingToday: true, dayStartMin: 255 }, {
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: false, suhoorLeadMinutes: 45 },
    });
    checkSuhoorReminder(noWake.p, ctx);
    expect(noWake.triggerTaskAlert).toHaveBeenCalledTimes(1);
  });
});

describe('unified wake and suhoor with a custom lead', () => {
  it.each([75, 90])('fires one card at Fajr - %i', (lead) => {
    const start = 300 - lead;
    const { p, triggerTaskAlert } = params(
      { isFastingToday: true, dayStartMin: start, todaySuhoorStartMin: start, suhoorStartMin: null },
      { lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true, suhoorLeadMinutes: lead } },
    );
    checkSuhoorReminder(p, ctx);
    checkWakeReminder(p, ctx);
    expect(triggerTaskAlert).toHaveBeenCalledTimes(1);
    expect(triggerTaskAlert).toHaveBeenCalledWith('⏰', 'general', expect.objectContaining({
      displayTitle: 'منبه الاستيقاظ والسحور', occurrenceKey: `wake_2026-01-01_${start}`,
    }));
  });
});

describe('fasting wake block', () => {
  it('shows no second live card on the unified wake minute', () => {
    const { p, triggerTaskAlert } = params({ isFastingToday: true, dayStartMin: 210 }, {
      travelState: { active: false },
      acknowledgedBlockIdsRef: { current: new Set<string>() },
      liveBlocks: [{ id: 'w', categoryAr: 'استيقاظ الصباح', startMin: 210, source: 'offline' }],
    });
    checkLiveBlockReminders(p, ctx);
    expect(triggerTaskAlert).not.toHaveBeenCalled();
  });
});
