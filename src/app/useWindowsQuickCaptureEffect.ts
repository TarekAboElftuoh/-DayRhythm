import { useEffect, useRef } from 'react';
import type { DayTask } from '../types/dayrhythm';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import {
  getWindowsWebView,
  type WindowsQuickCaptureAckMessage,
} from '../services/nativeBridgeTypes';
import {
  buildQuickDayTask,
  isWaveTwoQuickAction,
  readWidgetActionReceipts,
  recordWidgetActionReceipt,
} from './widgetActionValidation';

export interface HandleWindowsQuickCaptureDeps {
  tasks: readonly DayTask[];
  upsertTask: (task: DayTask) => void;
  activeTimeZone: string;
  postMessage?: (message: string) => void;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export interface HandleWindowsQuickCaptureResult {
  handled: boolean;
  created: boolean;
  acked: boolean;
  task?: DayTask;
}

function parseInboundMessage(raw: unknown): unknown {
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return raw;
}

function sendQuickCaptureAck(actionId: string, postMessage?: (message: string) => void): boolean {
  const sender = postMessage ?? getWindowsWebView()?.postMessage;
  if (typeof sender !== 'function') return false;
  const ack: WindowsQuickCaptureAckMessage = { type: 'quick-capture-ack', actionId };
  try {
    sender(JSON.stringify(ack));
    return true;
  } catch {
    return false;
  }
}

/**
 * Safe receiver for Windows WebView2 `capture_task` messages (`native/windows-dotnet/QuickCaptureForm.cs`).
 * Creates an unplaced DayTask (preserving optional `priority` / `durationMinutes` / `durationMin` and inline cues),
 * deduplicates replays, and posts `{ type: 'quick-capture-ack', actionId }` only after creation succeeds.
 */
export function handleWindowsQuickCaptureMessage(
  raw: unknown,
  deps: HandleWindowsQuickCaptureDeps,
): HandleWindowsQuickCaptureResult {
  const data = parseInboundMessage(raw);
  if (!isWaveTwoQuickAction(data) || data.kind !== 'capture_task') {
    return { handled: false, created: false, acked: false };
  }

  const receipts = new Set(readWidgetActionReceipts());
  if (receipts.has(data.actionId)) {
    return { handled: true, created: false, acked: sendQuickCaptureAck(data.actionId, deps.postMessage) };
  }

  const todayIso = getDateIsoInTimeZone(deps.activeTimeZone, new Date(data.timestampMs));
  const task = buildQuickDayTask(data.actionId, data.text, data.timestampMs, todayIso, {
    priority: data.priority,
    durationMin: data.durationMin,
    durationMinutes: data.durationMinutes,
    dueDate: data.dueDate,
  });

  const alreadyExists = deps.tasks.some((t) => t.id === task.id && !t.deleted);
  if (!alreadyExists) {
    try {
      deps.upsertTask(task);
    } catch {
      return { handled: true, created: false, acked: false };
    }
    deps.showToast?.(`✓ تمت إضافة «${task.title}» إلى المهام غير المجدولة`, 'success');
  }

  recordWidgetActionReceipt(data.actionId);
  const acked = sendQuickCaptureAck(data.actionId, deps.postMessage);
  return { handled: true, created: !alreadyExists, acked, task };
}

export interface UseWindowsQuickCaptureEffectParams {
  tasks: readonly DayTask[];
  upsertTask: (task: DayTask) => void;
  activeTimeZone: string;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useWindowsQuickCaptureEffect(p: UseWindowsQuickCaptureEffectParams): void {
  const latestRef = useRef(p);
  latestRef.current = p;

  useEffect(() => {
    const wv = getWindowsWebView();
    if (!wv?.addEventListener) return;
    const onMessage = (ev: { data: unknown }) => {
      const cur = latestRef.current;
      handleWindowsQuickCaptureMessage(ev.data, {
        tasks: cur.tasks,
        upsertTask: cur.upsertTask,
        activeTimeZone: cur.activeTimeZone,
        postMessage: wv.postMessage ? (msg) => wv.postMessage?.(msg) : undefined,
        showToast: cur.showToast,
      });
    };
    wv.addEventListener('message', onMessage);
    return () => { wv.removeEventListener?.('message', onMessage); };
  }, []);
}
