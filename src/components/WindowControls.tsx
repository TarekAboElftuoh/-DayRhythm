import React, { useEffect, useState } from 'react';
import { Minus, Square, Copy, X } from 'lucide-react';
import { getBridgeWindow } from '../services/nativeBridgeTypes';

declare global {
  interface Window {
    __DAYRHYTHM_BORDERLESS__?: boolean;
  }
}

function getBorderlessWebView() {
  const win = getBridgeWindow();
  return win?.__DAYRHYTHM_BORDERLESS__ ? win.chrome?.webview : undefined;
}

export const supportsBorderlessWindow = (): boolean => Boolean(getBorderlessWebView());

export const postWindowMessage = (type: string): void => {
  getBorderlessWebView()?.postMessage?.(type);
};

export const WindowControls: React.FC<{ sunMode?: boolean }> = ({ sunMode = false }) => {
  const [maximized, setMaximized] = useState(false);
  const webView = getBorderlessWebView();

  useEffect(() => {
    if (!webView) return;
    const onMessage = (e: { data: unknown }) => {
      let data = e.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (data && typeof data === 'object' && 'type' in data && data.type === 'window-maximized-state') {
        setMaximized('maximized' in data && Boolean(data.maximized));
      }
    };
    webView.addEventListener?.('message', onMessage);
    return () => webView.removeEventListener?.('message', onMessage);
  }, [webView]);

  if (!webView) return null;

  const base =
    'size-12 shrink-0 flex items-center justify-center dr-press dr-press--flat cursor-pointer select-none focus-visible:-outline-offset-4';
  const idle = sunMode ? 'text-[#4b4b55]' : 'text-[var(--text-muted)]';
  const minMax = sunMode
    ? `${idle} hover:text-[#18181b] hover:bg-veil/5 active:bg-veil/3`
    : `${idle} hover:text-ink hover:bg-ink/6 active:bg-ink/4`;
  const close = `${idle} hover:bg-[#C42B1C] hover:text-ink sun:hover:text-on-accent active:bg-[#C42B1C]/90 active:text-ink sun:active:text-on-accent`;
  const MaxIcon = maximized ? Copy : Square;

  return (
    <div dir="ltr" className="flex h-12 items-stretch self-stretch shrink-0">
      <button
        type="button"
        aria-label="Minimize"
        onClick={() => postWindowMessage('window-minimize')}
        className={`${base} ${minMax}`}
      >
        <Minus size={10} strokeWidth={1} absoluteStrokeWidth />
      </button>
      <button
        type="button"
        aria-label={maximized ? 'Restore' : 'Maximize'}
        onClick={() => postWindowMessage('window-toggle-maximize')}
        className={`${base} ${minMax}`}
      >
        <MaxIcon
          size={10}
          strokeWidth={1}
          absoluteStrokeWidth
          className={maximized ? 'rtl:-scale-x-100' : undefined}
        />
      </button>
      <button
        type="button"
        aria-label="Close"
        onClick={() => postWindowMessage('window-close')}
        className={`${base} ${close}`}
      >
        <X size={10} strokeWidth={1} absoluteStrokeWidth />
      </button>
    </div>
  );
};
