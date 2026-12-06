type HardwareStatus = 'applied' | 'available' | 'needs_permission' | 'unsupported';
type HardwareResult = { percent: number; status: HardwareStatus };

interface HardwareChargeLimitPort {
  postMessage(message: string): void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
}

declare global {
  interface Window {
    DayRhythmChargeLimit?: HardwareChargeLimitPort;
  }
}

let result: HardwareResult | null = null;
const listeners = new Set<() => void>();
const getPort = () => typeof window !== 'undefined' ? window.DayRhythmChargeLimit : undefined;

export const hasHardwareChargeLimitBridge = () => Boolean(getPort());
export const getHardwareChargeLimitResult = () => result;
export const subscribeHardwareChargeLimit = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

function onResult(event: MessageEvent<unknown>): void {
  if (typeof event.data !== 'string') return;
  let reply: unknown;
  try { reply = JSON.parse(event.data); } catch { return; }
  if (typeof reply !== 'object' || !reply || !('percent' in reply) || !('status' in reply)) return;
  const { percent, status } = reply;
  if (typeof percent !== 'number' || (
    status !== 'applied' && status !== 'available' && status !== 'needs_permission' && status !== 'unsupported'
  )) return;
  if (result?.percent === percent && result.status === status) return;
  result = { percent, status };
  listeners.forEach((listener) => listener());
}

export function requestHardwareChargeLimit(percent: number, apply: boolean): void {
  const port = getPort();
  if (!port) return;
  port.onmessage = onResult;
  port.postMessage(`${apply ? 'apply' : 'status'}:${percent}`);
}

export function openAndroidBatterySettings(): void {
  getPort()?.postMessage('open');
}
