import React, { useEffect, useState } from 'react';
import { Send, Square } from 'lucide-react';
import { ComposerChips } from './ComposerChips';
import { composerPlaceholder } from './engineCopy';
import type { LaneOverride } from './types';
import { GlassButton } from '../ui/GlassButton';

/** Owns the draft, so a keystroke renders the composer and not the message list. */
export const ChatComposer: React.FC<{
  lane: LaneOverride | null;
  onLaneChange: (lane: LaneOverride | null) => void;
  loading: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Returns false when the message was refused, which keeps the draft. */
  onSendMessage: (text: string) => boolean;
  onStopGeneration: () => void;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
}> = ({
  lane,
  onLaneChange,
  loading,
  textareaRef,
  onSendMessage,
  onStopGeneration,
  initialPrompt,
  onConsumeInitialPrompt,
}) => {
  const [input, setInput] = useState('');

  useEffect(() => {
    if (!initialPrompt) return;
    setInput(initialPrompt);
    onConsumeInitialPrompt?.();
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '44px';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input, textareaRef]);

  const sendDraft = () => {
    if (onSendMessage(input)) setInput('');
  };

  return (
  <>
    <ComposerChips lane={lane} onLaneChange={onLaneChange} loading={loading} onSend={onSendMessage} />

    <form
      onSubmit={(e) => {
        e.preventDefault();
        sendDraft();
      }}
      className="p-3 sm:p-4 border-t border-hairline bg-[var(--bg-surface)] flex shrink-0 items-end gap-2.5"
    >
      <textarea
        ref={textareaRef}
        rows={1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!loading && input.trim()) {
              sendDraft();
            }
          }
        }}
        placeholder={composerPlaceholder(lane)}
        aria-label="رسالتك للمساعد"
        className="flex-1 min-w-0 min-h-[44px] max-h-[140px] resize-none rounded-2xl border border-hairline bg-[var(--bg-card)] px-4 py-2.5 text-sm text-ink placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)] leading-5"
      />

      {loading ? (
        <GlassButton
          variant="danger"
          size="md"
          onClick={onStopGeneration}
          aria-label="إيقاف التوليد"
          className="snap-start whitespace-nowrap shrink-0"
        >
          <Square strokeWidth={1.75} className="w-4 h-4 fill-current" />
          <span className="max-sm:hidden">إيقاف</span>
        </GlassButton>
      ) : (
        <GlassButton
          type="submit"
          variant="primary"
          size="md"
          disabled={!input.trim()}
          aria-label="إرسال"
          className="min-w-11 max-sm:px-3.5 whitespace-nowrap shrink-0"
        >
          <Send strokeWidth={1.75} className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          <span className="max-sm:hidden">إرسال</span>
        </GlassButton>
      )}
    </form>
  </>
  );
};
