import { useCallback, useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { shouldAutoFocusComposer } from './composerFocus';

export interface UseGeminiScrollAndAutoSendParams {
  isActive: boolean;
  input: string;
  setInput: (v: string) => void;
  messages: PersistedChatMessage[];
  loading: boolean;
  streamingMsgId: string | null;
  activeLocation: { nameAr: string; lat: number; lng: number };
  setUserCoords: Dispatch<SetStateAction<{ lat: number; lng: number }>>;
  setGpsStatus: Dispatch<SetStateAction<string>>;
  abortControllerRef: MutableRefObject<AbortController | null>;
  textareaRef: MutableRefObject<HTMLTextAreaElement | null>;
  scrollContainerRef: MutableRefObject<HTMLDivElement | null>;
  userScrolledUpRef: MutableRefObject<boolean>;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
}

export function useGeminiScrollAndAutoSend(p: UseGeminiScrollAndAutoSendParams) {
  const {
    isActive,
    input,
    setInput,
    messages,
    loading,
    streamingMsgId,
    activeLocation,
    setUserCoords,
    setGpsStatus,
    abortControllerRef,
    textareaRef,
    scrollContainerRef,
    userScrolledUpRef,
    initialPrompt,
    onConsumeInitialPrompt,
  } = p;

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      // A remount (StrictMode) must not find the finished turn still holding the composer.
      abortControllerRef.current = null;
    };
  }, [abortControllerRef]);

  useEffect(() => {
    setUserCoords({ lat: activeLocation.lat, lng: activeLocation.lng });
    setGpsStatus(activeLocation.nameAr);
  }, [activeLocation, setGpsStatus, setUserCoords]);

  useEffect(() => {
    if (!userScrolledUpRef.current) {
      scrollContainerRef.current?.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: streamingMsgId ? 'auto' : 'smooth',
      });
    }
  }, [messages, loading, streamingMsgId, scrollContainerRef, userScrolledUpRef]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '44px';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input, textareaRef]);

  const focusComposerInput = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
      const len = el.value.length;
      el.setSelectionRange(len, len);
    } catch {
      el.focus();
    }
  }, [textareaRef]);

  /** Follows the live reply, which grows outside `messages`, unless the user scrolled up to read. */
  const followStream = useCallback(() => {
    const el = scrollContainerRef.current;
    if (el && !userScrolledUpRef.current) el.scrollTop = el.scrollHeight;
  }, [scrollContainerRef, userScrolledUpRef]);

  const scrollThreadToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    userScrolledUpRef.current = false;
  }, [scrollContainerRef, userScrolledUpRef]);

  useEffect(() => {
    if (!isActive) return;
    const autoFocus = shouldAutoFocusComposer();
    const rafId = window.requestAnimationFrame(() => {
      scrollThreadToBottom();
      if (autoFocus) focusComposerInput();
    });
    const timerId = window.setTimeout(() => {
      scrollThreadToBottom();
      if (autoFocus) focusComposerInput();
    }, 80);
    const lateId = window.setTimeout(scrollThreadToBottom, 600);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.clearTimeout(lateId);
    };
  }, [isActive, focusComposerInput, scrollThreadToBottom]);

  useEffect(() => {
    const onFocusChat = () => {
      if (shouldAutoFocusComposer()) window.requestAnimationFrame(() => focusComposerInput());
    };
    window.addEventListener('dayrhythm:focus-chat', onFocusChat);
    return () => window.removeEventListener('dayrhythm:focus-chat', onFocusChat);
  }, [focusComposerInput]);

  useEffect(() => {
    if (!initialPrompt) return;
    setInput(initialPrompt);
    onConsumeInitialPrompt?.();
  }, [initialPrompt, onConsumeInitialPrompt, setInput]);

  return { focusComposerInput, scrollThreadToBottom, followStream };
}
