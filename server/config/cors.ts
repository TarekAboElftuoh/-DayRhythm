import type { NextFunction, Request, Response } from 'express';

const DEFAULT_ALLOWED_ORIGINS = new Set<string>([
  'https://gen-lang-client-0625331922.web.app',
  'https://gen-lang-client-0625331922.firebaseapp.com',
]);

function getExtraAllowedOrigins(): string[] {
  const raw = process.env.ALLOWED_ORIGIN || '';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin || typeof origin !== 'string' || origin === 'null') {
    return false;
  }
  if (DEFAULT_ALLOWED_ORIGINS.has(origin)) {
    return true;
  }
  if (getExtraAllowedOrigins().includes(origin)) {
    return true;
  }
  const allowLocalhost =
    process.env.NODE_ENV !== 'production' || process.env.ALLOW_LOCALHOST_CORS === 'true';
  if (
    allowLocalhost &&
    (origin.startsWith('http://localhost:') ||
      origin === 'http://localhost' ||
      origin.startsWith('http://127.0.0.1:') ||
      origin === 'http://127.0.0.1' ||
      origin.startsWith('https://localhost:') ||
      origin === 'https://localhost')
  ) {
    return true;
  }
  return false;
}

export function corsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (isAllowedCorsOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin!);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Cache-Control, x-user-uid, x-client-id, x-firebase-id-token, x-time-zone'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  } else if (req.method === 'OPTIONS' && origin) {
    res.status(403).end();
    return;
  }

  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  // Keeps window.opener intact for Firebase Google OAuth signInWithPopup across Desktop & Mobile Chrome
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
}
