import { describe, expect, it } from 'vitest';
import {
  detectSettingConflict,
  findNearDuplicate,
  inferSettingKey,
  liveSettingValuesFromProfile,
  SETTING_CONFLICT_LABEL_AR,
  shouldRouteToSettings,
} from './memoryConflicts';

describe('memoryConflicts', () => {
  const live = {
    weightKg: 80,
    sleepTargetMinutes: 450,
    dailyWaterTargetMl: 3000,
    fastingDays: [1, 4],
  };

  it('infers setting keys for current-value statements and ignores goals or naps', () => {
    expect(inferSettingKey('وزني 85 كيلو')).toBe('weightKg');
    expect(inferSettingKey('بنام 6 ساعات')).toBe('sleepTargetMinutes');
    expect(inferSettingKey('بشرب 2 لتر ميه كل يوم')).toBe('dailyWaterTargetMl');
    expect(inferSettingKey('بصوم الخميس')).toBe('fastingDays');
    expect(shouldRouteToSettings('وزني حالياً 90 كيلو')).toBe('weightKg');

    expect(inferSettingKey('عايز وزني يبقى 70 كيلو')).toBeUndefined();
    expect(inferSettingKey('بنام 2 ساعة الضهر')).toBeUndefined();
    expect(inferSettingKey('مش بصوم الخميس')).toBeUndefined();
    expect(inferSettingKey('القهوة قبل العصر بس')).toBeUndefined();
  });

  it('flags rules that conflict with live settings using «يتعارض مع إعداداتك»', () => {
    expect(detectSettingConflict({ text: 'وزني 95 كيلو' }, live)).toEqual({
      settingKey: 'weightKg',
      labelAr: SETTING_CONFLICT_LABEL_AR,
    });
    expect(detectSettingConflict({ text: 'بنام 5 ساعات', settingKey: 'sleepTargetMinutes' }, live)).toEqual({
      settingKey: 'sleepTargetMinutes',
      labelAr: SETTING_CONFLICT_LABEL_AR,
    });
    expect(detectSettingConflict({ text: 'وزني 80 كيلو' }, live)).toBeNull();
    expect(detectSettingConflict({ text: 'بصوم الإثنين' }, live)).toBeNull();
    expect(detectSettingConflict({ text: 'القهوة قبل العصر بس' }, live)).toBeNull();
  });

  it('extracts live settings cleanly from LifeProfile', () => {
    expect(liveSettingValuesFromProfile(undefined)).toBeUndefined();
    expect(liveSettingValuesFromProfile(live)).toEqual(live);
  });

  it('detects exact and near-duplicate memories so UI can offer replace', () => {
    const existing = [
      { id: 'm1', ruleText: 'القهوة قبل العصر بس' },
      { id: 'm2', ruleText: 'لا مواعيد بعد 10 مساءً' },
    ];
    const exact = findNearDuplicate('القهوة قبل العصر بس', existing);
    expect(exact).toMatchObject({ existingId: 'm1', similarity: 1 });

    const near = findNearDuplicate('القهوة قبل العصر فقط', existing);
    expect(near?.existingId).toBe('m1');
    expect(near?.similarity).toBeGreaterThanOrEqual(0.62);

    expect(findNearDuplicate('أحب المشي بعد الفجر', existing)).toBeNull();
  });
});
