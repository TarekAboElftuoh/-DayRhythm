import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerAction } from '../../ai/registry';
import { apiStreamGeminiChatClient } from './chatStream';
import type { GeminiModelPart } from '../../ai/toolLoop';

vi.mock('./config', async (importOriginal) => ({
  ...await importOriginal<typeof import('./config')>(),
  getGeminiApiKey: () => 'test-key',
  resolveGeminiModelOrder: () => ['test-model'],
}));

const reply = (parts: GeminiModelPart[], stream = true) => {
  const json = JSON.stringify({ candidates: [{ content: { role: 'model', parts } }] });
  return new Response(stream ? `data: ${json}\n\n` : json);
};

const settingsRead = { functionCall: { id: 'read1', name: 'get_settings', args: { path: 'appSettings.waterRemindersEnabled' } } };
const request = { message: 'Check my water reminder', settingsSnapshot: { appSettings: { waterRemindersEnabled: true } } };
const handlers = () => ({ onDelta: vi.fn(), onDone: vi.fn() });

afterEach(() => vi.unstubAllGlobals());

describe('Gemini chat function responses', () => {
  it('preserves signed parts and call order, keeps proposals, and emits only the final text', async () => {
    const mutation = vi.fn();
    registerAction({ id: 'test_auto', schema: { type: 'OBJECT' }, description: 'Test action', riskLevel: 'auto', handler: mutation });
    const parts = [
      { text: 'Interim text' },
      { ...settingsRead, thoughtSignature: 'original-signature' },
      { functionCall: { name: 'test_auto' } },
      { functionCall: { name: 'propose_task_actions', args: {
        taskActions: [{ operation: 'create', title: 'Book dentist', taskListId: 'list' }],
        summaryAr: 'مهمة جديدة',
      } } },
    ];
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(reply(parts))
      .mockResolvedValueOnce(reply([{ text: 'Internal thought', thought: true }, { text: 'Water reminders are enabled.' }]));
    vi.stubGlobal('fetch', fetchMock);
    const callbacks = handlers();
    await apiStreamGeminiChatClient(request, callbacks);

    const nextBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(nextBody.contents.slice(-2)).toEqual([
      { role: 'model', parts },
      { role: 'user', parts: [
        { functionResponse: { id: 'read1', name: 'get_settings', response: { result: { path: 'appSettings.waterRemindersEnabled', value: true } } } },
        { functionResponse: { name: 'test_auto', response: { status: 'pending_user_confirmation', executed: false } } },
        { functionResponse: { name: 'propose_task_actions', response: { status: 'pending_user_confirmation', executed: false } } },
      ] },
    ]);
    expect(mutation).not.toHaveBeenCalled();
    expect(callbacks.onDelta.mock.calls).toEqual([['Water reminders are enabled.']]);
    expect(callbacks.onDone).toHaveBeenCalledWith(expect.objectContaining({
      usedReadTools: true,
      pendingProposal: expect.objectContaining({ taskActions: [expect.objectContaining({ title: 'Book dentist' })] }),
    }));
  });

  it('executes a read hop and keeps read + proposal tools available within MAX_READ_HOPS', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    fetchMock.mockResolvedValueOnce(reply([settingsRead]));
    fetchMock.mockResolvedValueOnce(reply([{ text: 'Final answer.' }]));
    vi.stubGlobal('fetch', fetchMock);
    const callbacks = handlers();
    await apiStreamGeminiChatClient(request, callbacks);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const lastBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(lastBody.contents).toHaveLength(3);
    const names = lastBody.tools[0].functionDeclarations.map(({ name }: { name: string }) => name);
    expect(names).toContain('get_settings');
    expect(names).toContain('propose_task_actions');
    expect(callbacks.onDelta.mock.calls).toEqual([['Final answer.']]);
    expect(callbacks.onDone).toHaveBeenCalledWith(expect.objectContaining({ pendingProposal: undefined }));
  });

  it('uses the second request for JSON when the stream is empty', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(''))
      .mockResolvedValueOnce(reply([{ text: 'Enabled.' }], false));
    vi.stubGlobal('fetch', fetchMock);
    const callbacks = handlers();
    await apiStreamGeminiChatClient(request, callbacks);
    expect(fetchMock.mock.calls[1][0]).toContain(':generateContent?');
    expect(callbacks.onDone).toHaveBeenCalledWith(expect.objectContaining({ text: 'Enabled.' }));
  });

  it('caps repeated read requests at MAX_READ_HOPS + 1 and offers only proposal tools on the final hop', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => reply([settingsRead]));
    vi.stubGlobal('fetch', fetchMock);
    const callbacks = handlers();
    await apiStreamGeminiChatClient(request, callbacks);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    const finalBody = JSON.parse(String(fetchMock.mock.calls[4][1]?.body));
    const names = finalBody.tools[0].functionDeclarations.map(({ name }: { name: string }) => name);
    expect(names).not.toContain('get_settings');
    expect(names).toContain('propose_task_actions');
  });
});
