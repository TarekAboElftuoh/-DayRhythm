import { WebSocket } from 'ws';

export interface SyncClientEntry {
  ws: WebSocket;
  clientId: string;
}

export interface ServerBatterySnapshot {
  levelPct: number;
  charging: boolean;
  chargeLimitPct: number;
  updatedAtMs: number;
  deviceLabel: string;
}

export const syncRooms = new Map<string, Set<SyncClientEntry>>();
export const latestBatteryByUid = new Map<string, ServerBatterySnapshot>();

export function broadcastUserSync(
  uid: string,
  payload: Record<string, unknown>,
  excludeClientId?: string
): void {
  if (!uid) return;
  const room = syncRooms.get(uid);
  if (!room || room.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const entry of room) {
    if (excludeClientId && entry.clientId === excludeClientId) continue;
    if (entry.ws.readyState === WebSocket.OPEN) {
      try {
        entry.ws.send(serialized);
      } catch {
        // ignore broken socket
      }
    }
  }
}
