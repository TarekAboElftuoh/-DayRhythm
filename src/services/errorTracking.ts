import * as Sentry from '@sentry/react';

/**
 * Production error tracking (Sentry). Inert unless VITE_SENTRY_DSN is set at build time.
 * Personal data and credentials are stripped before anything leaves the device.
 */

const SENSITIVE_PATTERNS: RegExp[] = [
  /ya29\.[A-Za-z0-9._-]+/g, // Google OAuth access tokens
  /1\/\/[A-Za-z0-9._-]{20,}/g, // Google refresh tokens
  /AIza[A-Za-z0-9_-]{20,}/g, // Google API keys (Gemini, Firebase)
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, // e-mail addresses
];

export function scrubSensitiveText(text: string): string {
  return SENSITIVE_PATTERNS.reduce((acc, re) => acc.replace(re, '[redacted]'), text);
}

let initialized = false;

export function initErrorTracking(): void {
  if (initialized) return;
  const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_APP_VERSION as string | undefined,
    // No user identity, cookies, IPs or request bodies; no tracing/replay to keep the bundle small.
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeSend(event) {
      delete event.user;
      if (event.request) {
        delete event.request.cookies;
        delete event.request.headers;
        delete event.request.data;
        delete event.request.query_string;
      }
      if (event.message) event.message = scrubSensitiveText(event.message);
      for (const ex of event.exception?.values ?? []) {
        if (ex.value) ex.value = scrubSensitiveText(ex.value);
      }
      if (event.extra) {
        for (const key of Object.keys(event.extra)) {
          const v = event.extra[key];
          if (typeof v === 'string') event.extra[key] = scrubSensitiveText(v);
        }
      }
      return event;
    },
    beforeBreadcrumb() {
      // Breadcrumbs can capture UI text and URLs with personal content; drop them.
      return null;
    },
  });
  initialized = true;
}

export function reportError(error: unknown, context?: Record<string, string>): void {
  if (!initialized) return;
  Sentry.captureException(error, context ? { extra: context } : undefined);
}
