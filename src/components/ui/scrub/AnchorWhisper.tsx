import React, { useRef } from 'react';
import { useTr } from '../../../engines/i18nLive';

type AnchorHintProps = { text: string; onNudge?: () => void; nudgeLabel?: string };

/**
 * Smoothly reveals and collapses an advisory anchor-conflict whisper (e.g. prayer/sleep).
 * - `reserve={false}`: renders nothing.
 * - `reserve={true}`: keeps a fixed `min-h-11` slot and fades opacity smoothly.
 * - `reserve` omitted: smoothly opens/closes via CSS `grid-template-rows` + `opacity`.
 */
export const AnchorWhisper: React.FC<AnchorHintProps & { show: boolean; reserve?: boolean }> = ({
  show, reserve, text, onNudge, nudgeLabel,
}) => {
  const tr = useTr();
  // Retain the last visible label while collapsing on the client so text fades out smoothly.
  const lastHint = useRef<AnchorHintProps>(show ? { text, onNudge, nudgeLabel } : { text: '' });
  if (show && text) lastHint.current = { text, onNudge, nudgeLabel };
  if (reserve === false) return null;

  const displayed = show ? { text, onNudge, nudgeLabel } : lastHint.current;
  const row = 'flex min-h-11 w-full flex-wrap content-center items-center gap-x-1 text-start dr-phone-meta text-xs font-medium leading-5';
  const content = displayed.text ? (
    <div
      inert={!show}
      aria-hidden={!show}
      className={`text-[var(--dr-warning-ink)] transition-opacity duration-[220ms] ease-out motion-reduce:duration-0 ${
        show ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {displayed.onNudge ? (
        <button
          type="button"
          disabled={!show}
          onClick={displayed.onNudge}
          className={`${row} dr-press cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]`}
        >
          <span>{displayed.text}</span>
          <span className="text-[var(--accent-primary)]">{displayed.nudgeLabel ?? tr(' · انقل بعدها ←', ' · Move after it →')}</span>
        </button>
      ) : (
        <p className={row}>{displayed.text}</p>
      )}
    </div>
  ) : null;

  if (reserve === true) {
    return (
      <div dir={tr('rtl', 'ltr')} className="min-h-11">
        <span role="status" className="sr-only">{show ? text : ''}</span>
        {content}
      </div>
    );
  }

  return (
    <>
      <span role="status" className="sr-only">{show ? text : ''}</span>
      <div
        dir={tr('rtl', 'ltr')}
        className={`grid transition-[grid-template-rows,opacity] duration-[220ms] ease-out motion-reduce:duration-0 ${
          show ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="min-h-0 overflow-clip">
          {content}
        </div>
      </div>
    </>
  );
};
