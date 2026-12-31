import React from 'react';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion';
import { useTr } from '../../../engines/i18nLive';

type AnchorHintProps = { text: string; onNudge?: () => void; nudgeLabel?: string };

const AnchorHint: React.FC<AnchorHintProps> = ({ text, onNudge, nudgeLabel }) => {
  const isPresent = useIsPresent();
  const tr = useTr();
  const reducedMotion = useReducedMotion();
  const hidden = { opacity: 0, y: reducedMotion ? 0 : -4 };
  const row = 'flex min-h-11 w-full flex-wrap content-center items-center gap-x-1 text-start dr-phone-meta text-xs font-medium leading-5';

  return (
    <m.div
      aria-hidden={isPresent ? undefined : true}
      initial={reducedMotion ? false : hidden}
      animate={{ opacity: 1, y: 0 }}
      exit={hidden}
      transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' }}
      className="text-[var(--dr-warning-ink)]"
    >
      {onNudge ? (
        <button
          type="button"
          disabled={!isPresent}
          onClick={onNudge}
          className={`${row} dr-press cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent-primary)]`}
        >
          <span>{text}</span>
          <span className="text-[var(--accent-primary)]">{nudgeLabel ?? tr(' · انقل بعدها ←', ' · Move after it →')}</span>
        </button>
      ) : (
        <p className={row}>{text}</p>
      )}
    </m.div>
  );
};

/** Reserve the hint row while scrubbing a selected time. */
export const AnchorWhisper: React.FC<AnchorHintProps & { show: boolean; reserve?: boolean }> = ({
  show, reserve = show, ...hint
}) => {
  const tr = useTr();
  if (!reserve) return null;

  return (
    <div dir={tr('rtl', 'ltr')} className="min-h-11">
      <span role="status" className="sr-only">{show ? hint.text : ''}</span>
      <AnimatePresence>
        {show && <AnchorHint key="anchor-whisper" {...hint} />}
      </AnimatePresence>
    </div>
  );
};
