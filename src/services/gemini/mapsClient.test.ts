import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const chatMock = vi.hoisted(() => ({
  apiStreamGeminiChatClient: vi.fn(),
}));

vi.mock('./chatStream', () => ({
  apiStreamGeminiChatClient: chatMock.apiStreamGeminiChatClient,
}));

import { apiStreamGeminiMapsClient } from './mapsClient';

function hangingFetch(): Promise<Response> {
  return new Promise<Response>(() => {
    // intentionally never resolves
  });
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('apiStreamGeminiMapsClient (Pack D)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    chatMock.apiStreamGeminiChatClient.mockImplementation(async (_payload, handlers) => {
      handlers.onDone({ text: 'ok' });
      return true;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('calls Gemini by 9 s when all map providers hang, with route fast', async () => {
    const fetchMock = vi.fn().mockImplementation(hangingFetch);
    vi.stubGlobal('fetch', fetchMock);

    const onDone = vi.fn();
    const promise = apiStreamGeminiMapsClient(
      { query: 'أقرب مسجد', lat: 30.05, lng: 31.23 },
      { onDelta: vi.fn(), onDone }
    );

    await vi.advanceTimersByTimeAsync(8_999);
    expect(chatMock.apiStreamGeminiChatClient).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await expect(promise).resolves.toBe(true);
    expect(chatMock.apiStreamGeminiChatClient).toHaveBeenCalledTimes(1);
    const [chatPayload] = chatMock.apiStreamGeminiChatClient.mock.calls[0];
    expect(chatPayload.route).toBe('fast');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('returns Photon places when Overpass hangs', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('overpass-api.de')) return hangingFetch();
      if (url.includes('photon.komoot.io')) {
        return Promise.resolve(
          jsonResponse({
            features: [
              {
                geometry: { coordinates: [31.2305, 30.0505] },
                properties: { name: 'مسجد النور', street: 'شارع التحرير', city: 'القاهرة' },
              },
            ],
          })
        );
      }
      return hangingFetch();
    });
    vi.stubGlobal('fetch', fetchMock);

    const onDone = vi.fn();
    const promise = apiStreamGeminiMapsClient(
      { query: 'أقرب مسجد', lat: 30.05, lng: 31.23 },
      { onDelta: vi.fn(), onDone }
    );

    await vi.advanceTimersByTimeAsync(9_000);
    await expect(promise).resolves.toBe(true);

    expect(chatMock.apiStreamGeminiChatClient).toHaveBeenCalledTimes(1);
    const [chatPayload] = chatMock.apiStreamGeminiChatClient.mock.calls[0];
    expect(chatPayload.route).toBe('fast');
    expect(chatPayload.message).toContain('مسجد النور');
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        places: expect.arrayContaining([
          expect.objectContaining({ title: 'مسجد النور' }),
        ]),
      })
    );
  });

  it('sorts 40 Overpass results by distance so the nearest last item is shown first', async () => {
    const elements = Array.from({ length: 39 }, (_, i) => ({
      lat: 30.05 + 0.002 + i * 0.0002,
      lon: 31.23,
      tags: { 'name:ar': `مسجد بعيد ${i + 1}` },
    }));
    elements.push({
      lat: 30.0501,
      lon: 31.23,
      tags: { 'name:ar': 'أقرب مسجد فعلاً' },
    });

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      expect(url).toContain('overpass-api.de');
      const body = decodeURIComponent(String(init?.body ?? ''));
      expect(body).toContain('around:500,');
      expect(body).toContain('out center tags 100;');
      return jsonResponse({ elements });
    });
    vi.stubGlobal('fetch', fetchMock);

    const onDone = vi.fn();
    await expect(
      apiStreamGeminiMapsClient(
        { query: 'أقرب مسجد', lat: 30.05, lng: 31.23 },
        { onDelta: vi.fn(), onDone }
      )
    ).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const doneArg = onDone.mock.calls[0][0];
    expect(doneArg.places[0].title).toBe('أقرب مسجد فعلاً');
    expect(doneArg.places).toHaveLength(7);
    const [chatPayload] = chatMock.apiStreamGeminiChatClient.mock.calls[0];
    expect(chatPayload.message).toContain('1. أقرب مسجد فعلاً');
  });

  it('stops immediately on user abort with no further fetch and no Gemini call', async () => {
    const fetchMock = vi.fn().mockImplementation(hangingFetch);
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    const promise = apiStreamGeminiMapsClient(
      { query: 'أقرب مسجد', lat: 30.05, lng: 31.23 },
      { signal: controller.signal, onDelta: vi.fn(), onDone: vi.fn() }
    );
    const settled = promise.catch((err) => err);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    controller.abort();
    const error = await settled;
    expect(error).toBeInstanceOf(DOMException);
    expect((error as DOMException).name).toBe('AbortError');

    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(chatMock.apiStreamGeminiChatClient).not.toHaveBeenCalled();
  });

  it('does not fetch or call Gemini if signal is already aborted', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const controller = new AbortController();
    controller.abort();

    await expect(
      apiStreamGeminiMapsClient(
        { query: 'أقرب مسجد', lat: 30.05, lng: 31.23 },
        { signal: controller.signal, onDelta: vi.fn(), onDone: vi.fn() }
      )
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(chatMock.apiStreamGeminiChatClient).not.toHaveBeenCalled();
  });
});
