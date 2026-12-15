import type { Request, Response } from 'express';
import { broadcastUserSync } from '../socketHandler';

/** Validate Bearer Authorization header or send a 401 JSON error response. */
export function requireBearerAuthHeader(
  req: Request,
  res: Response,
  unauthorizedMessage: string
): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: unauthorizedMessage });
    return null;
  }
  return authHeader;
}

/** Map Google API 401 errors to HTTP 401 and all other errors to HTTP 500. */
export function extractGoogleApiErrorStatus(err: unknown): 401 | 500 {
  return typeof err === 'object' && err !== null && 'code' in err && Number((err as { code?: unknown }).code) === 401
    ? 401
    : 500;
}

/** Generate an operation ID and broadcast a cross-device sync event when a user UID is present. */
export function emitUserSync(
  req: Request,
  res: Response,
  scope: 'calendar' | 'tasks',
  action: string,
  opPrefix: 'cal' | 'tsk'
): string {
  const uidHeader = String(res.locals.firebaseUser?.uid ?? '').trim();
  const clientIdHeader = String(req.headers['x-client-id'] ?? '').trim();
  const opId = `${opPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (uidHeader) {
    broadcastUserSync(
      uidHeader,
      {
        type: 'sync',
        opId,
        clientId: clientIdHeader || 'server',
        scope,
        action,
        undoSnapshot: ((req.body ?? {}) as { undoSnapshot?: unknown }).undoSnapshot,
        timestampMs: Date.now(),
      },
      clientIdHeader || undefined
    );
  }
  return opId;
}
