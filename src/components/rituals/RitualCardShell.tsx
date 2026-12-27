import React from 'react';
import { X } from 'lucide-react';

export const RitualCardShell: React.FC<{
  title: string;
  dismissLabel: string;
  onDismiss: () => void;
  children: React.ReactNode;
}> = ({ title, dismissLabel, onDismiss, children }) => (
  <section dir="rtl" aria-label={title} className="glass-card rounded-2xl border p-4 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-sm font-bold text-ink">{title}</h2>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={dismissLabel}
        className="dr-press min-h-11 min-w-11 flex items-center justify-center rounded-xl text-zinc-400 hover:text-ink hover:bg-track/60 sun:hover:bg-[var(--sun-hover)] transition-colors cursor-pointer shrink-0"
      >
        <X aria-hidden="true" strokeWidth={1.75} className="w-4 h-4" />
      </button>
    </div>
    {children}
  </section>
);
