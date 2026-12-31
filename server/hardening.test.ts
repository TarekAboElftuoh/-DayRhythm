import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { attachWebSocketServer } from './socketHandler';

const servers: http.Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
});

async function start() {
  const server = http.createServer();
  const wss = attachWebSocketServer(server, {} as never);
  servers.push(server);
  server.on('close', () => wss.close());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { wss, url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const outcome = (url: string, origin?: string) =>
  new Promise<string>((resolve) => {
    const ws = new WebSocket(url, origin ? { origin } : {});
    ws.on('open', () => {
      resolve('open');
      ws.close();
    });
    ws.on('error', () => resolve('refused'));
  });

describe('server hardening', () => {
  // Native audit P1-15.
  it('refuses other paths and unknown origins before sign-in', async () => {
    const { url } = await start();
    expect(await outcome(`${url}/other`)).toBe('refused');
    expect(await outcome(`${url}/ws/sync`, 'https://evil.example')).toBe('refused');
    expect(await outcome(`${url}/ws/sync`)).toBe('open');
  });

  it('closes a socket that sends an oversized message', async () => {
    const { url } = await start();
    const code = await new Promise<number>((resolve) => {
      const ws = new WebSocket(`${url}/ws/sync`);
      ws.on('open', () => ws.send('x'.repeat(300 * 1024)));
      ws.on('close', resolve);
      ws.on('error', () => {});
    });
    expect([1006, 1009]).toContain(code); // the error handler may cut the socket before the close frame
  });

  // Native audit P1-16.
  it('keeps development opt-in and local', () => {
    const server = readFileSync('server.ts', 'utf8');
    expect(server).toContain("process.argv.includes('--dev')");
    expect(server).toContain("process.env.HOST || '127.0.0.1'");
    expect(readFileSync('.env.example', 'utf8')).not.toContain('VITE_GEMINI_API_KEY');
  });

  // Native audit P1-17 and P1-19.
  it('has no unused task routes and never rebuilds a published release', () => {
    expect(readFileSync('server/calendarRoutes.ts', 'utf8')).not.toContain('registerTasksRoutes');
    const script = readFileSync('scripts/create-draft-release.sh', 'utf8');
    expect(script.indexOf('is already published')).toBeGreaterThan(-1);
    expect(script.indexOf('is already published')).toBeLessThan(script.indexOf('gh release delete'));
  });
});
