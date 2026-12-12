/** Pure parsing and labels for the Screen Shield capability reports. */
import type { AndroidNativeBridge, ScreenShieldCapability, WindowsScreenShieldStatus } from '../../services/nativeBridgeTypes';

function parseHostMessage(data: unknown): object | null {
  try {
    const value: unknown = typeof data === 'string' ? JSON.parse(data) : data;
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export interface AndroidShieldReport {
  capability: ScreenShieldCapability | null;
  activeStage: number | null;
}

const METHOD_AR: Record<string, string> = { hardware: 'سطوع العتاد', software: 'تعتيم برمجي', none: 'لا يوجد' };
export const methodLabel = (method: string): string => METHOD_AR[method] ?? method;
export const stageLabel = (stage: number | null): string =>
  stage === null ? 'غير متاح' : stage > 0 ? `المرحلة ${stage}` : 'غير نشط';

function readJson(read: (() => string) | undefined): object | null {
  try {
    return parseHostMessage(read?.());
  } catch {
    return null;
  }
}

export function readAndroidShieldReport(bridge: AndroidNativeBridge | undefined): AndroidShieldReport | null {
  if (!bridge?.getScreenShieldStatus && !bridge?.getScreenShieldCapability) return null;
  const status = readJson(bridge.getScreenShieldStatus?.bind(bridge));
  const cap = readJson(bridge.getScreenShieldCapability?.bind(bridge));
  const flag = (k: string) => cap !== null && Reflect.get(cap, k) === true;
  const method: unknown = cap ? Reflect.get(cap, 'brightnessMethod') : undefined;
  const stage: unknown = status ? Reflect.get(status, 'activeStage') : undefined;
  return {
    capability: typeof method === 'string'
      ? {
          brightnessMethod: method,
          canDimHardware: flag('canDimHardware'), canWriteSystemSettings: flag('canWriteSystemSettings'),
          canDrawOverlay: flag('canDrawOverlay'), hdrBypassSupported: flag('hdrBypassSupported'),
          darkRoomAdaptive: flag('darkRoomAdaptive'),
        }
      : null,
    activeStage: typeof stage === 'number' ? stage : null,
  };
}

export function parseWindowsShieldStatus(data: unknown): WindowsScreenShieldStatus | null {
  const msg = parseHostMessage(data);
  if (!msg || Reflect.get(msg, 'type') !== 'screenShieldStatus') return null;
  const method: unknown = Reflect.get(msg, 'brightnessMethod');
  const stage: unknown = Reflect.get(msg, 'activeStage');
  if (typeof method !== 'string' || typeof stage !== 'number') return null;
  return {
    type: 'screenShieldStatus', brightnessMethod: method, activeStage: stage,
    hdrBypassed: Reflect.get(msg, 'hdrBypassed') === true,
  };
}
