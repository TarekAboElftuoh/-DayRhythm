import express from 'express';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCalendarRoutes } from './calendarRoutes';

const patch = vi.fn(async (_request: { requestBody: Record<string, unknown> }) => ({ data: { id: 'event123' } }));

vi.mock('./config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./config')>()),
  getGoogleCalendarClient: () => ({ events: { patch } }),
}));
vi.mock('./security', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./security')>()),
  requireFirebaseIdTokenHeader: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('./routes/workspaceShared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./routes/workspaceShared')>()),
  emitUserSync: () => 'op',
}));

let server: http.Server | undefined;
afterEach(() => { server?.close(); patch.mockClear(); });

async function execute(action: Record<string, unknown>) {
  const app = express();
  app.use(express.json());
  registerCalendarRoutes(app);
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server!.once('listening', resolve));
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/calendar/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test' },
    body: JSON.stringify({ actions: [{ eventId: 'event123', title: 'اسم جديد', ...action }] }),
  });
  expect(response.status).toBe(200);
  return patch.mock.calls[0][0].requestBody;
}

describe('calendar update keeps the event time unless a new one is given', () => {
  it.each([
    ['a rename', { operation: 'update' }],
    ['a date without a time', { operation: 'update', dateIso: '2026-12-10' }],
    ['a time without a date', { operation: 'shift', startTime24: '15:00' }],
  ])('leaves start and end alone for %s', async (_name, action) => {
    const body = await execute(action);
    expect(body).not.toHaveProperty('start');
    expect(body).not.toHaveProperty('end');
    expect(body.summary).toBe('اسم جديد');
  });

  it('moves the event when both date and time are given', async () => {
    const body = await execute({ operation: 'update', dateIso: '2026-12-10', startTime24: '15:00', durationMinutes: 30 });
    expect(body).toMatchObject({
      start: { dateTime: expect.stringContaining('2026-12-10T15:00:00') },
      end: { dateTime: expect.stringContaining('2026-12-10T15:30:00') },
    });
  });
});
