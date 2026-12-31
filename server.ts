import express from 'express';
import http from 'http';
import path from 'path';
import { PORT, corsMiddleware } from './server/config';
import { attachWebSocketServer, syncRooms } from './server/socketHandler';
import { registerGeminiRoutes } from './server/geminiRoutes';
import { registerCalendarRoutes } from './server/calendarRoutes';

export type {
  CalendarActionProposal,
  TaskActionProposal,
  MedicationActionProposal,
  CreativeActivityActionProposal,
  MemoryActionProposal,
} from './server/config';

async function startServer() {
  const app = express();
  const isDev = process.argv.includes('--dev');
  app.use(express.json({ limit: '1mb' }));
  app.use(corsMiddleware);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      wsSyncRooms: syncRooms.size,
      serverTimeIso: new Date().toISOString(),
    });
  });

  registerCalendarRoutes(app);
  const chatBridge = registerGeminiRoutes(app);

  const httpServer = http.createServer(app);

  // Real-Time Cross-Device Sync + Ultra-Low-Latency Gemini Chat WebSocket Hub (/ws/sync)
  // Disable perMessageDeflate + enable TCP_NODELAY so chat token deltas flush immediately with zero buffering delay
  attachWebSocketServer(httpServer, chatBridge, isDev);

  if (isDev) {
    // Dev only: vite is a devDependency, so production must not load it.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (process.env.DISABLE_HMR === 'true') {
      const NO_HMR_VITE_CLIENT = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends HTMLElement {}
`.trim();

      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(NO_HMR_VITE_CLIENT);
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Final Express 5 error handler: rejected async handlers get clean JSON, not Express's HTML 500.
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const rawStatus = (err as { status?: unknown } | null)?.status;
    const status = typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
    console.error(`[server] ${status} error:`, err);
    res.status(status).json({
      error: status >= 500 ? 'Internal server error' : 'Request failed',
      status,
    });
  });

  // Local only unless HOST says otherwise: a dev server serves every VITE_ value to whoever can reach it.
  const host = process.env.HOST || '127.0.0.1';
  httpServer.listen(PORT, host, () => {
    console.log(`DayRhythm server listening on http://${host}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start DayRhythm server:', err);
  process.exit(1);
});
