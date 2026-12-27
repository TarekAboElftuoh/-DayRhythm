import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Square } from 'lucide-react';
import { ComposerChips } from './ComposerChips';
import { composerPlaceholder } from './engineCopy';
import type { LaneOverride } from './types';
import { resolveVoiceSubmission, useVoiceInput } from './useVoiceInput';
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
  const draftBeforeVoiceRef = useRef('');

  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      const outcome = resolveVoiceSubmission(draftBeforeVoiceRef.current, transcript);
      if (outcome.mode === 'send') {
        if (onSendMessage(outcome.text)) setInput('');
        else setInput(outcome.text);
      } else if (outcome.mode === 'append') {
        setInput(outcome.text);
      }
    },
    [onSendMessage],
  );

  const voice = useVoiceInput({
    lang: 'ar-EG',
    onTranscript: handleVoiceTranscript,
  });

  useEffect(() => {
    if (!initialPrompt) return;
    setInput(initialPrompt);
    onConsumeInitialPrompt?.();
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    if (loading && voice.isListening) voice.stopListening();
  }, [loading, voice.isListening, voice.stopListening]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '44px';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input, textareaRef]);

  const sendDraft = () => {
    if (voice.isListening) voice.stopListening();
    if (onSendMessage(input)) setInput('');
  };

  const toggleVoice = () => {
    if (loading) return;
    if (voice.isListening) {
      voice.stopListening();
      return;
    }
    draftBeforeVoiceRef.current = input;
    voice.startListening();
  };

  const showVoiceStatus = voice.isListening || Boolean(voice.error);

  return (
  <>
    <ComposerChips lane={lane} onLaneChange={onLaneChange} loading={loading} onSend={onSendMessage} />

    {showVoiceStatus && (
      <div
        role="status"
        aria-live="polite"
        className="px-3 sm:px-4 py-1.5 border-t border-hairline bg-[var(--bg-surface)] flex items-center gap-2 text-xs transition-opacity duration-200 motion-reduce:transition-none"
      >
        {voice.isListening ? (
          <>
            <span
              className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--dr-aqua)] animate-pulse motion-reduce:animate-none"
              aria-hidden="true"
            />
            <span className="text-[var(--dr-aqua)] font-medium shrink-0">جارٍ الاستماع</span>
            {voice.interimText && (
              <span className="min-w-0 truncate text-[var(--text-muted)]">{voice.interimText}</span>
            )}
          </>
        ) : (
          <span className="min-w-0 truncate text-rose-400">{voice.error}</span>
        )}
      </div>
    )}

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
        onChange={(e) => {
          if (voice.error) voice.clearError();
          setInput(e.target.value);
        }}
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

      <GlassButton
        type="button"
        variant={voice.isListening ? 'pill-active' : 'ghost'}
        size="icon"
        disabled={loading || !voice.isSupported}
        onClick={toggleVoice}
        aria-label={voice.isListening ? 'إيقاف الاستماع' : 'إدخال صوتي'}
        aria-pressed={voice.isListening}
        className="min-h-[44px] min-w-[44px] shrink-0"
      >
        {voice.isListening ? (
          <MicOff strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
        ) : (
          <Mic strokeWidth={1.75} className="w-4 h-4" aria-hidden="true" />
        )}
      </GlassButton>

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
