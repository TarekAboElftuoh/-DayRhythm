import React from 'react';
import { PanelLeftClose, PanelLeftOpen, RefreshCw, RotateCcw } from 'lucide-react';
import type { GeminiConnectionStatus } from '../../services/apiClient';
import { GlassButton } from '../ui/GlassButton';
import { useOnline } from './useOnline';
import { engineStatus, type EngineTone } from './engineCopy';

const TONE_DOT: Record<EngineTone, string> = {
  ok: 'bg-[var(--dr-success)]',
  busy: 'bg-amber-400 motion-safe:animate-pulse',
  off: 'bg-[var(--dr-danger)]',
};

export const AssistantHeader: React.FC<{
  geminiStatus: GeminiConnectionStatus;
  onProbe: () => void;
  onOpenKey: () => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onReset: () => void;
}> = ({ geminiStatus, onProbe, onOpenKey, panelOpen, onTogglePanel, onReset }) => {
  const online = useOnline();
  const checking = online && geminiStatus.status === 'checking';
  const status = engineStatus({ online, checking, connected: geminiStatus.connected });
  const ToggleIcon = panelOpen ? PanelLeftClose : PanelLeftOpen;
  const line = (
    <>
      <span className={`h-2 w-2 shrink-0 rounded-full transition-colors ${TONE_DOT[status.tone]}`} aria-hidden="true" />
      <span role="status" className="min-w-0 truncate">{status.text}</span>
    </>
  );

  return (
    <header className="shrink-0 border-b border-hairline pb-1">
      <div className="flex items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-base font-bold text-ink sm:text-lg">المساعد</h1>
        <GlassButton
          variant={panelOpen ? 'pill-active' : 'default'}
          size="icon"
          onClick={onTogglePanel}
          aria-label="الذاكرة والنهارده"
          title="الذاكرة والنهارده"
          aria-expanded={panelOpen}
          aria-controls="assistant-context-sheet"
          className="shrink-0"
        >
          <ToggleIcon strokeWidth={1.75} className="h-4 w-4 text-[var(--dr-aqua)]" aria-hidden="true" />
        </GlassButton>
        <GlassButton size="icon" onClick={onReset} aria-label="محادثة جديدة" title="محادثة جديدة" className="shrink-0">
          <RotateCcw strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
        </GlassButton>
      </div>
      {/* Fixed height, so a status change never moves the thread. */}
      <div className="flex min-h-11 items-center gap-2 text-xs text-[var(--text-muted)]">
        {!online ? <div className="flex min-w-0 items-center gap-2">{line}</div> : (
          <button
            type="button"
            onClick={onProbe}
            title={geminiStatus.error || 'إعادة فحص الاتصال'}
            className="dr-press dr-press--flat flex min-h-11 min-w-0 cursor-pointer items-center gap-2 rounded-xl"
          >
            {line}
            <RefreshCw strokeWidth={1.75} className={`h-3.5 w-3.5 shrink-0 ${checking ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        )}
        {online && geminiStatus.status === 'offline' && (
          <GlassButton variant="ghost" size="sm" onClick={onOpenKey} className="ms-auto shrink-0 whitespace-nowrap">
            مفتاح <bdi dir="ltr">API</bdi>
          </GlassButton>
        )}
      </div>
    </header>
  );
};
