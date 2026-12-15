import React, { useRef, useState } from 'react';

export interface SettingsPane {
  id: string;
  label: string;
  node: React.ReactNode;
}

/** Phone: sections stacked. PC: section list beside the content. */
export const SettingsPanes: React.FC<{ sections: SettingsPane[]; twoPane: boolean }> = ({ sections, twoPane }) => {
  const [activeId, setActiveId] = useState(sections[0]?.id);
  const paneRef = useRef<HTMLDivElement>(null);

  if (!twoPane) {
    return <>{sections.map((s) => <React.Fragment key={s.id}>{s.node}</React.Fragment>)}</>;
  }

  return (
    <div className="flex-1 min-h-0 flex gap-4">
      <nav aria-label="أقسام الإعدادات" className="w-44 shrink-0 overflow-y-auto space-y-1">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={s.id === activeId ? 'true' : undefined}
            onClick={() => { setActiveId(s.id); paneRef.current?.scrollTo(0, 0); }}
            className={`dr-press w-full min-h-[44px] px-3 rounded-xl text-start text-[13px] font-semibold cursor-pointer transition-colors ${
              s.id === activeId ? 'bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)]' : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-ink'
            }`}
          >
            {s.label}
          </button>
        ))}
      </nav>
      {/* Sections stay mounted so their local state survives switching. */}
      <div ref={paneRef} className="flex-1 min-w-0 overflow-y-auto pb-16">
        {sections.map((s) => (
          <div
            key={s.id}
            hidden={s.id !== activeId}
            className="motion-safe:starting:opacity-0 motion-safe:transition-opacity motion-safe:duration-[180ms] motion-safe:ease-out"
          >
            {s.node}
          </div>
        ))}
      </div>
    </div>
  );
};
