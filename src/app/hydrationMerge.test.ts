import { describe, expect, it, beforeEach } from 'vitest';
import { filterQueuedPatches, overlayDeviceLocation, recordDeviceLocationFix, getDeviceLocationFix, resetDeviceLocationFix } from './hydrationMerge';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { setSpircHydrated, sendEntity, setActiveSpircHandle } from '../services/spirc/entityBus';

const fix = { currentLat: 30.1, currentLng: 31.2, currentCityName: 'Giza', currentTimeZone: 'Africa/Cairo' };

describe('filterQueuedPatches', () => {
  it('drops whole-object patches the cloud already holds, keeps the rest', () => {
    const q = [{ lifeProfile: DEFAULT_LIFE_PROFILE }, { appSettings: {}, quietMode: 'normal' }, { habits: [] }] as never[];
    const out = filterQueuedPatches(q, { lifeProfile: DEFAULT_LIFE_PROFILE, appSettings: {} } as never) as Array<Record<string, unknown>>;
    expect(out).toEqual([{ quietMode: 'normal' }, { habits: [] }]);
  });
  it('keeps everything on a brand-new account', () => {
    const q = [{ lifeProfile: DEFAULT_LIFE_PROFILE }] as never[];
    expect(filterQueuedPatches(q, null)).toHaveLength(1);
  });
});

describe('overlayDeviceLocation', () => {
  beforeEach(resetDeviceLocationFix);
  it('puts only the four location fields over the cloud profile', () => {
    const cloud = { ...DEFAULT_LIFE_PROFILE, adhanLeadMinutes: 7 };
    const out = overlayDeviceLocation(cloud, fix)!;
    expect(out.currentCityName).toBe('Giza');
    expect(out.adhanLeadMinutes).toBe(7);
  });
  it('returns null with no fix or no difference', () => {
    expect(overlayDeviceLocation(DEFAULT_LIFE_PROFILE, null)).toBeNull();
    expect(overlayDeviceLocation({ ...DEFAULT_LIFE_PROFILE, ...fix }, fix)).toBeNull();
  });
  it('only keeps a complete fix', () => {
    recordDeviceLocationFix({ currentLat: 1 });
    expect(getDeviceLocationFix()).toBeNull();
    recordDeviceLocationFix(fix);
    expect(getDeviceLocationFix()).toEqual(fix);
  });
});

describe('sendEntity hydration gate', () => {
  it('is a no-op until hydrated', () => {
    let sent = 0;
    setActiveSpircHandle({ sendEntity: () => { sent++; return true; } } as never);
    setSpircHydrated(false);
    expect(sendEntity('travel', '', {})).toBe(false);
    expect(sent).toBe(0);
    setSpircHydrated(true);
    expect(sendEntity('travel', '', {})).toBe(true);
    expect(sent).toBe(1);
    setActiveSpircHandle(null);
  });
});
