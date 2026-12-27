/**
 * Universal platform detection service for DayRhythm.
 * Distinguishes cleanly between Desktop (Windows PC / Mac) and Mobile (Android APK / Smartphone).
 */
import { getAndroidBridge, getWindowsWebView } from './nativeBridgeTypes';

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  // 1. Android WebKit Bridge
  if (Boolean(getAndroidBridge())) {
    return true;
  }
  // 2. Mobile User Agent
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export function isWindowsNative(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(getWindowsWebView()?.postMessage);
}

export function isAndroidNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(getAndroidBridge());
}

/**
 * Which nav a device gets (phone: Phone tab, PC: Desktop tab). Never decided by window width,
 * so a narrow PC window keeps the Desktop tab it is offered.
 */
export function resolveNavPlatform(): 'mobile' | 'desktop' {
  return isMobileDevice() ? 'mobile' : 'desktop';
}
