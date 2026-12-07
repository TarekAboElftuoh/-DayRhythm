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
    'h-full w-11 flex items-center justify-center transition-colors cursor-pointer select-none';
  const hover = sunMode
    ? 'text-zinc-600 hover:bg-black/[0.06] hover:text-zinc-900'
    : 'text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100';
  const close = 'text-inherit hover:bg-rose-500/20 hover:text-rose-400';
  const divider = sunMode ? 'border-black/10' : 'border-white/10';
  const MaxIcon = maximized ? Copy : Square;

  return (
    <div
      dir="ltr"
      className={`flex h-full items-stretch self-stretch shrink-0 border-s ${divider}`}
    >
      <button
        type="button"
        aria-label="Minimize"
        onClick={() => postWindowMessage('window-minimize')}
        className={`${base} ${hover}`}
      >
        <Minus className="w-4 h-4" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        aria-label={maximized ? 'Restore' : 'Maximize'}
        onClick={() => postWindowMessage('window-toggle-maximize')}
        className={`${base} ${hover}`}
      >
        <MaxIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        aria-label="Close"
        onClick={() => postWindowMessage('window-close')}
        className={`${base} ${hover} ${close}`}
      >
        <X className="w-4 h-4" strokeWidth={1.75} />
      </button>
    </div>
  );
};
