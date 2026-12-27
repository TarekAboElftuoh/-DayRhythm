import React from 'react';
import { emitFocusAction, type CapsuleFocusView } from './capsuleFocus';

const BUTTON_CLASS =
  'dr-press dr-press--chip min-h-11 min-w-11 cursor-pointer rounded-xl border border-[var(--border-subtle)] px-2 text-xs font-semibold text-[var(--dr-aqua)] hover:bg-[var(--dr-aqua)]/12';

// The capsule shell starts a window drag on mouse down and opens the app on double click / Enter.
const stop = (e: React.SyntheticEvent) => e.stopPropagation();
const stopActivationKeys = (e: React.KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
};

export const CapsuleFocusRow = ({ focus, divider }: { focus: CapsuleFocusView; divider: string }) => (
  <div role="group" aria-label="جلسة التركيز" className={`flex flex-col gap-1 ${divider}`}>
    <div className="max-w-44 truncate text-xs font-semibold">{focus.title}</div>
    <div className="text-xs tabular-nums opacity-70">
      <bdi dir="ltr">{focus.elapsedMinutes} / {focus.plannedMinutes}</bdi> د
      {focus.paused ? ' · متوقف' : ''}
    </div>
    <div className="h-1 overflow-clip rounded-full bg-[var(--border-subtle)]" aria-hidden="true">
      <div className="h-full rounded-full bg-[var(--dr-aqua)]" style={{ width: `${focus.progressPct}%` }} />
    </div>
    <div className="flex gap-1" onMouseDown={stop} onDoubleClick={stop} onKeyDown={stopActivationKeys}>
      <button
        type="button"
        className={BUTTON_CLASS}
        onClick={() => emitFocusAction(focus.paused ? 'focus_resume' : 'focus_pause', focus.sessionId)}
      >
        {focus.paused ? 'استئناف' : 'إيقاف'}
      </button>
      <button
        type="button"
        className={BUTTON_CLASS}
        aria-label="أضف خمس دقائق"
        onClick={() => emitFocusAction('focus_extend_5', focus.sessionId)}
      >
        <bdi dir="ltr">+5</bdi>
      </button>
      <button type="button" className={BUTTON_CLASS} onClick={() => emitFocusAction('focus_complete', focus.sessionId)}>
        تم
      </button>
    </div>
  </div>
);
