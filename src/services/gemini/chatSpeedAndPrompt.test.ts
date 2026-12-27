import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildChatSystemInstruction } from './chatPromptBuilder';
import { DAYRHYTHM_SYSTEM_INSTRUCTION } from './systemInstruction';
import { ADVISOR_PROMPT_AR } from '../../ai/advisorPrompt';
import { getLiveSnapshotObject } from '../../ai/liveSnapshot';
import { apiStreamGeminiChatClient } from './chatStream';
import { getLastChatUsage, mergeUsageMetadata } from './chatShared';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import type { ChatRequestPayload } from './config';

vi.mock('./config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./config')>()),
  getGeminiApiKey: () => 'test-key',
  resolveGeminiModelOrder: () => ['test-model'],
}));

function buildBusyDayPayload(message = 'رتب يومي النهارده'): ChatRequestPayload {
  const baseDate = '2026-12-23';
  return {
    message,
    contextSummary: `${'معلومات سياق يومي '.repeat(140)}\n=== نوافذ الفراغ ===\nمكرر يجب حذفه`,
    learnedContext: 'مثال متعلم: يحب القراءة بعد الفجر لمدة 30 دقيقة.',
    longTermChatContext: 'مقتطف قديم '.repeat(200),
    settingsSnapshot: { lifeProfile: DEFAULT_LIFE_PROFILE },
    calendarEvents: Array.from({ length: 30 }, (_, i) => ({
      id: `ev_${i}`,
      summary: `اجتماع مشروع ${i + 1}`,
      start: `${baseDate}T${String(8 + (i % 12)).padStart(2, '0')}:00:00+02:00`,
      end: `${baseDate}T${String(8 + (i % 12)).padStart(2, '0')}:30:00+02:00`,
    })),
    tasks: Array.from({ length: 20 }, (_, i) => ({
      id: `t_${i}`,
      taskListId: 'default',
      title: `مهمة يومية رقم ${i + 1}`,
      status: i < 15 ? 'needsAction' : 'completed',
      due: `${baseDate}T12:00:00Z`,
    })),
    medications: Array.from({ length: 4 }, (_, i) => ({
      id: `med_${i}`,
      name: `دواء ${i + 1}`,
      times24: ['08:00', '20:00'],
      remainingDoses: 12,
      totalDoses: 30,
    })),
    habits: Array.from({ length: 8 }, (_, i) => ({
      id: `h_${i}`,
      title: `عادة ${i + 1}`,
      status: 'active' as const,
      anchor: 'after-fajr' as const,
      durationMin: 20,
      resolvedTimeLabel: '06:00 ص – 06:20 ص',
    })),
    creativeActivities: Array.from({ length: 8 }, (_, i) => ({
      id: `c_${i}`,
      name: `هواية ${i + 1}`,
      weeklyGoalSessions: 3,
      sessionsThisWeek: 1,
      sessionMinutes: 30,
    })),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('Phase 3 Track C: prompt size, prefix order, and deduplication', () => {
  it('places static instructions before dynamic date/time and trims busy-day prompt', () => {
    const payload = buildBusyDayPayload('رتب يومي النهارده');
    const { systemInstruction } = buildChatSystemInstruction(payload, { lean: false });

    const staticEnd = systemInstruction.indexOf(ADVISOR_PROMPT_AR) + ADVISOR_PROMPT_AR.length;
    const dynamicDatePos = systemInstruction.indexOf('التاريخ:');
    expect(systemInstruction.startsWith(DAYRHYTHM_SYSTEM_INSTRUCTION)).toBe(true);
    expect(staticEnd).toBeLessThan(dynamicDatePos);

    // Learned examples survive long contextSummary (D5) and duplicate free-window prose is stripped.
    expect(systemInstruction).toContain('مثال متعلم: يحب القراءة بعد الفجر');
    expect(systemInstruction).not.toContain('مكرر يجب حذفه');

    // Long lists are capped with read-tool hints instead of dumping 30 events + 20 tasks.
    expect(systemInstruction).toContain('get_day');
    expect(systemInstruction).not.toContain('اجتماع مشروع 25');
    expect(systemInstruction).not.toContain('مهمة يومية رقم 18');

    // Dynamic portion stays compact (< 6,000 chars even on a busy day).
    const dynamicSize = systemInstruction.length - staticEnd;
    expect(dynamicSize).toBeLessThan(6000);
  });

  it('drops duplicate next24h/tasks/habits arrays from LIVE_STATE and emits compact counts', () => {
    const payload = buildBusyDayPayload();
    const snapshot = getLiveSnapshotObject(payload, {
      now: new Date('2026-12-23T06:00:00+02:00'),
      todayIso: '2026-12-23',
    });
    expect(snapshot).not.toHaveProperty('next24h');
    expect(snapshot).not.toHaveProperty('tasks');
    expect(snapshot).not.toHaveProperty('habits');
    expect(snapshot.counts).toMatchObject({ upcomingEvents: 30, openTasks: 15, activeHabits: 8 });
  });
});

describe('Phase 3 Track C: real streaming and usageMetadata', () => {
  it('emits text deltas live during SSE streaming without duplicating them on finish', async () => {
    const encoder = new TextEncoder();
    const events: string[] = [];
    let releaseSecondChunk!: () => void;
    const secondChunkGate = new Promise<void>((resolve) => { releaseSecondChunk = resolve; });

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const chunk1 = JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'أهلاً ' }] } }],
          usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 5, totalTokenCount: 405, cachedContentTokenCount: 250 },
        });
        controller.enqueue(encoder.encode(`data: ${chunk1}\n\n`));
        await secondChunkGate;
        const chunk2 = JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'يا طارق' }] } }],
          usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 12, totalTokenCount: 412, cachedContentTokenCount: 250 },
        });
        controller.enqueue(encoder.encode(`data: ${chunk2}\n\n`));
        controller.close();
      },
    });

    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(stream)));
    const onDelta = vi.fn((delta: string) => {
      events.push(`delta:${delta}`);
      if (delta === 'أهلاً ') releaseSecondChunk();
    });
    const onDone = vi.fn(() => events.push('done'));

    await apiStreamGeminiChatClient({ message: 'صباح الخير' }, { onDelta, onDone });

    expect(events).toEqual(['delta:أهلاً ', 'delta:يا طارق', 'done']);
    expect(onDelta).toHaveBeenCalledTimes(2);
    expect(getLastChatUsage()).toEqual({
      promptTokenCount: 400,
      candidatesTokenCount: 12,
      totalTokenCount: 412,
      cachedContentTokenCount: 250,
    });
  });

  it('merges usageMetadata across tool-loop hops', () => {
    expect(
      mergeUsageMetadata(
        { promptTokenCount: 500, candidatesTokenCount: 20, totalTokenCount: 520, cachedContentTokenCount: 300 },
        { promptTokenCount: 600, candidatesTokenCount: 40, totalTokenCount: 640, cachedContentTokenCount: 300 },
      ),
    ).toEqual({
      promptTokenCount: 1100,
      candidatesTokenCount: 60,
      totalTokenCount: 1160,
      cachedContentTokenCount: 600,
      thoughtsTokenCount: undefined,
    });
  });
});
