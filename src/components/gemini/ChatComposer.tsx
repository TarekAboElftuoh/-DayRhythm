import React from 'react';
import { Mic, MicOff, Send, Square } from 'lucide-react';
import type { AiProviderMode } from '../../ai/providerMode';
import { ComposerChips } from './ComposerChips';
import { composerPlaceholder } from './engineCopy';
import type { LaneOverride } from './types';
import { GlassButton } from '../ui/GlassButton';

export const ChatComposer: React.FC<{
  engine: AiProviderMode;
  lane: LaneOverride | null;
  onLaneChange: (lane: LaneOverride | null) => void;
  loading: boolean;
  input: string;
  setInput: (val: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  isListeningVoice: boolean;
  voiceNote: string;
  onToggleVoiceInput: () => void;
  onStopVoiceIfListening: () => void;
  onSendMessage: (overrideText?: string) => void;
  onStopGeneration: () => void;
}> = ({
  engine,
  lane,
  onLaneChange,
  loading,
  input,
  setInput,
  textareaRef,
  isListeningVoice,
  voiceNote,
  onToggleVoiceInput,
  onStopVoiceIfListening,
  onSendMessage,
  onStopGeneration,
}) => (
  <>
    <ComposerChips engine={engine} lane={lane} onLaneChange={onLaneChange} loading={loading} onSend={onSendMessage} />

    {voiceNote && (
      <div className="px-4 py-1.5 border-t border-hairline bg-[var(--dr-aqua)]/[0.06] text-xs text-[var(--dr-aqua)] flex shrink-0 items-center justify-between gap-2 overflow-hidden">
        <span>{voiceNote}</span>
        {isListeningVoice && (
          <GlassButton variant="danger" size="sm" onClick={onToggleVoiceInput} className="whitespace-nowrap">
            إيقاف
          </GlassButton>
        )}
      </div>
    )}

    <form
      onSubmit={(e) => {
        e.preventDefault();
        onStopVoiceIfListening();
        onSendMessage();
      }}
      className="p-3 sm:p-4 border-t border-hairline bg-[var(--bg-surface)] flex shrink-0 items-end gap-2.5"
    >
      <GlassButton
        variant={isListeningVoice ? 'danger' : 'default'}
        size="icon"
        onClick={onToggleVoiceInput}
        disabled={loading}
        aria-label={isListeningVoice ? 'إيقاف التسجيل الصوتي' : 'تحدث بالصوت'}
        title={isListeningVoice ? 'اضغط لإيقاف الاستماع' : 'إدخال صوتي'}
        className="shrink-0"
      >
        {isListeningVoice ? <MicOff strokeWidth={1.75} className="w-4 h-4" /> : <Mic strokeWidth={1.75} className="w-4 h-4" />}
      </GlassButton>

      <textarea
        ref={textareaRef}
        rows={1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!loading && input.trim()) {
              onStopVoiceIfListening();
              onSendMessage();
            }
          }
        }}
        placeholder={isListeningVoice ? 'تكلّم الآن…' : composerPlaceholder(engine, lane)}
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
