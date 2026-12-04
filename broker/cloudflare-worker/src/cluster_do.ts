import { ClusterDoStorage, type ApplyResult, type ImportEntityInput } from './doStorage';
import { handleWebSocketUpgrade, routeWebSocketMessage } from './doSessionRouter';

export interface Env {
  CLUSTER_DO: DurableObjectNamespace;
  AUTH_TOKEN?: string;
}

export type { ApplyResult };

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
      return handleWebSocketUpgrade(this.ctx);
    }

    if (url.pathname.endsWith('/admin/import') && request.method === 'POST') {
      const body = (await request.json()) as { entities?: ImportEntityInput[] };
      const imported = this.storage.importEntities(body.entities ?? []);
      return Response.json({ ok: true, imported });
    }

    if (url.pathname.endsWith('/state')) {
      return Response.json(this.storage.exportState());
    }

    return new Response('DayRhythm ClusterDO Ready', { status: 200 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    this.storage.ensureSchema();
    routeWebSocketMessage(this.ctx, this.storage, ws, message);
  }
}
