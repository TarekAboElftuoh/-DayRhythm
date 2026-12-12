import React from 'react';
import { Mic, MicOff, Send, Square } from 'lucide-react';
import { QUICK_ACTION_CHIPS, SUGGESTED_PROMPTS, type AssistantMode } from './types';
import { FluentEmoji } from '../FluentEmoji';
import { GlassButton } from '../ui/GlassButton';

export const ChatComposer: React.FC<{
  mode: AssistantMode;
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
  mode,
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
    <div className="px-3 sm:px-4 py-2 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] flex shrink-0 items-center gap-2 overflow-x-auto bg-[var(--bg-surface)] no-scrollbar">
      {mode === 'chat'
        ? QUICK_ACTION_CHIPS.map((chip, idx) => (
            <GlassButton
              key={idx}
              variant="pill"
              size="sm"
              disabled={loading}
              onClick={() => onSendMessage(chip.prompt)}
              className="whitespace-nowrap shrink-0"
            >
              <FluentEmoji emoji={chip.emoji} size={14} className="shrink-0" />
              <span>{chip.label}</span>
            </GlassButton>
          ))
        : SUGGESTED_PROMPTS[mode].map((prompt, idx) => (
            <GlassButton
              key={idx}
              variant="pill"
              size="sm"
              disabled={loading}
              onClick={() => onSendMessage(prompt)}
              className="whitespace-nowrap shrink-0"
            >
              {prompt}
            </GlassButton>
          ))}
    </div>

    {voiceNote && (
      <div className="px-4 py-1.5 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--dr-aqua)]/[0.06] text-xs text-[var(--dr-aqua)] flex shrink-0 items-center justify-between gap-2 overflow-hidden">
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
      className="p-3 sm:p-4 border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] flex shrink-0 items-end gap-2.5"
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
        placeholder={
          isListeningVoice
            ? 'تكلّم الآن...'
            : mode === 'maps'
              ? 'ابحث عن أقرب مسجد أو مكان...'
              : mode === 'search'
                ? 'ابحث مباشرة على الويب...'
                : 'اكتب أمرك لـ Gemini…'
        }
        className="flex-1 min-w-0 min-h-[44px] max-h-[140px] resize-none rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-card)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--dr-aqua)] leading-relaxed"
      />

      {loading ? (
        <GlassButton
          variant="danger"
          size="md"
          onClick={onStopGeneration}
          aria-label="إيقاف التوليد"
          className="whitespace-nowrap shrink-0"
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
          className="max-sm:px-3.5 whitespace-nowrap shrink-0"
        >
          <Send strokeWidth={1.75} className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          <span className="max-sm:hidden">إرسال</span>
        </GlassButton>
      )}
    </form>
  </>
);
