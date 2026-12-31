import type { WebSocket, WebSocketServer } from 'ws';

export function reapDeadSockets(wss: WebSocketServer, aliveSockets: WeakMap<WebSocket, boolean>): void {
  // Server-side dead-connection reaper: terminates half-open WebSockets automatically
  const wsHeartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (aliveSockets.get(client) === false) {
        try {
          client.terminate();
        } catch {
          // ignore
        }
        return;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        try {
          client.terminate();
        } catch {
          // ignore
        }
      }
    });
  }, 30_000);
  wss.on('close', () => clearInterval(wsHeartbeatInterval));
}
