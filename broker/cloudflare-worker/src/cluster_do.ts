import { ClusterDoStorage, type ApplyResult } from './doStorage';
import { handleWebSocketUpgrade, routeWebSocketMessage, sweepExpired } from './doSessionRouter';

export interface Env {
  CLUSTER_DO: DurableObjectNamespace;
  /** Firebase project whose ID tokens are accepted (`[vars]` in wrangler.toml). */
  FIREBASE_PROJECT_ID?: string;
  /** Optional comma-separated uid list. Empty means every signed-in account of the project. */
  ALLOWED_UIDS?: string;
}

export type { ApplyResult };

/** Set by index.ts from the verified token; whatever the caller sent is overwritten. */
export const TOKEN_EXPIRY_HEADER = 'x-dayrhythm-token-exp';

function selectWebSocketSubprotocol(request: Request): string | undefined {
  const raw = request.headers.get('Sec-WebSocket-Protocol') ?? '';
  for (const part of raw.split(',')) {
    if (part.trim() === 'dayrhythm-spirc') return 'dayrhythm-spirc';
  }
  return undefined;
}

/** One account's room. Reached only through index.ts, which picks it from the verified token's uid. */
export class ClusterDO implements DurableObject {
  private ctx: DurableObjectState;
  private storage: ClusterDoStorage;

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
    this.storage = new ClusterDoStorage(ctx);
  }

  async fetch(request: Request): Promise<Response> {
    this.storage.ensureSchema();
    const url = new URL(request.url);

    if (request.headers.get('Upgrade') === 'websocket') {
      const expMs = Number(request.headers.get(TOKEN_EXPIRY_HEADER)) || 0;
      const response = handleWebSocketUpgrade(this.ctx, selectWebSocketSubprotocol(request), expMs);
      if (expMs > 0) {
        const armed = await this.ctx.storage.getAlarm();
        if (armed === null || expMs < armed) await this.ctx.storage.setAlarm(expMs);
      }
      return response;
    }

    if (url.pathname.endsWith('/state')) {
      return Response.json(this.storage.exportState());
    }

    return new Response('DayRhythm ClusterDO Ready', { status: 200 });
  }

  async alarm(): Promise<void> {
    const next = sweepExpired(this.ctx.getWebSockets());
    if (next) await this.ctx.storage.setAlarm(next);
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    this.storage.ensureSchema();
    routeWebSocketMessage(this.ctx, this.storage, ws, message);
  }
}
