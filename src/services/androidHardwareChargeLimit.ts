type HardwareStatus = 'applied' | 'shizuku_not_running' | 'shizuku_permission_required' | 'failed';
type HardwareResult = { percent: number; status: HardwareStatus; reason?: string };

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
    status !== 'applied' && status !== 'shizuku_not_running' && status !== 'shizuku_permission_required' && status !== 'failed'
  )) return;
  const reason = 'reason' in reply && typeof reply.reason === 'string' ? reply.reason : undefined;
  if (result?.percent === percent && result.status === status && result.reason === reason) return;
  result = { percent, status, reason };
  listeners.forEach((listener) => listener());
}

function sendRequest(command: 'apply' | 'status' | 'enable', percent: number): void {
  const port = getPort();
  if (!port) return;
  port.onmessage = onResult;
  port.postMessage(`${command}:${percent}`);
}

export function requestHardwareChargeLimit(percent: number, apply: boolean): void {
  sendRequest(apply ? 'apply' : 'status', percent);
}

export function enableHardwareChargeLimit(percent: number): void {
  sendRequest('enable', percent);
}
