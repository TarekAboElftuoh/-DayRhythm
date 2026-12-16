import { browserTimeZone } from './browserTimeZone';

let active = '';

/** The app publishes travel/profile zone here for code with no React context. */
export function setActiveTimeZone(timeZone: string | undefined): void {
  active = timeZone ?? '';
}

export const getActiveTimeZone = (): string => active || browserTimeZone();
