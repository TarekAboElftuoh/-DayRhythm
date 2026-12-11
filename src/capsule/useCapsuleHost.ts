import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { AUTO_SUN_OVERRIDE_KEY } from '../app/autoSunThemeStore';
import { getWindowsWebView } from '../services/nativeBridgeTypes';
import {
  createInitialCapsuleState,
  readCapsuleSunMode,
  SUN_MODE_KEY,
  type CapsuleState,
} from './capsuleModel';

export function postCapsuleMessage(msg: Record<string, unknown>): void {
  try {
    getWindowsWebView()?.postMessage?.(JSON.stringify(msg));
  } catch {
    // not hosted in WebView2 (e.g. opened in a normal browser for preview)
  }
}

export function useCapsuleHost(shellRef: RefObject<HTMLDivElement | null>, shapeRadius: number) {
  const search = typeof window === 'undefined' ? '' : window.location.search;
  const [state, setState] = useState<CapsuleState>(() => createInitialCapsuleState(search));
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [docVisible, setDocVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible',
  );
  const [, setStorageTick] = useState(0);
  const shapeRadiusRef = useRef(shapeRadius);
  shapeRadiusRef.current = shapeRadius;

  useEffect(() => {
    const bridge = getWindowsWebView();
    if (!bridge) return;
    const onMsg = (e: { data: unknown }) => {
      const data = e.data as { type?: string; state?: Partial<CapsuleState> } | null;
      if (data?.type === 'capsule-state' && data.state) {
        setState((prev) => ({ ...prev, ...data.state }));
      }
    };
    bridge.addEventListener?.('message', onMsg);
    return () => bridge.removeEventListener?.('message', onMsg);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onVisibility = () => setDocVisible(document.visibilityState === 'visible');
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === SUN_MODE_KEY || ev.key === AUTO_SUN_OVERRIDE_KEY || ev.key === null) {
        setStorageTick((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const isSun = readCapsuleSunMode(state, search, nowMs);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('theme-sun', isSun);
    document.documentElement.style.setProperty('background', 'transparent', 'important');
    document.body.style.setProperty('background', 'transparent', 'important');
  }, [isSun]);

  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const report = () => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      postCapsuleMessage({
        type: 'capsule-size',
        w: Math.ceil(r.width),
        h: Math.ceil(r.height),
        radius: shapeRadiusRef.current,
      });
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    void document.fonts?.ready.then(report);
    return () => ro.disconnect();
  }, [shellRef, shapeRadius]);

  return { state, nowMs, docVisible, isSun };
}
