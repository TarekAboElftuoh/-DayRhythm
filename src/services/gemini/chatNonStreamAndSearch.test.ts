import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiStreamGeminiSearchClient } from './chatNonStreamAndSearch';

vi.mock('./config', async (importOriginal) => ({
  ...await importOriginal<typeof import('./config')>(),
  getGeminiApiKey: () => 'test-key',
  resolveGeminiModelOrder: () => ['test-model'],
}));

const answer = 'هذه نتيجة البحث.';
const textCandidate = { content: { parts: [{ thought: true, text: 'Internal thought' }, { text: answer }] } };
const redirect = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/source';

function stream(...candidates: unknown[]) {
  return new Response(candidates.map((candidate) => `data: ${JSON.stringify({ candidates: [candidate] })}`).join('\n\n'));
}

function runSearch(fetchMock: typeof fetch) {
  vi.stubGlobal('fetch', fetchMock);
  const callbacks = { onDelta: vi.fn(), onDone: vi.fn() };
  return apiStreamGeminiSearchClient({ query: ' سعر الدولار ' }, callbacks).then(() => callbacks);
}

afterEach(() => vi.unstubAllGlobals());

describe('Gemini Search grounding', () => {
  it('requests Google Search and reads deduplicated web citations from late metadata', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(stream(
      textCandidate,
      { groundingMetadata: { webSearchQueries: ['سعر الدولار'], groundingChunks: [
        { web: { uri: ` ${redirect} `, title: ' البنك المركزي ' } },
        { web: { uri: 'https://example.org/rate' } },
      ] } },
      { groundingMetadata: { groundingChunks: [
        { web: { uri: redirect, title: 'Duplicate' } },
        { web: { uri: 'javascript:alert(1)', title: 'Unsafe' } },
        { web: { uri: 'https://[' } },
        { web: { title: 'Missing URI' } },
        { retrievedContext: { uri: 'https://example.com' } },
        null,
      ] } },
    ));

    const { onDelta, onDone } = await runSearch(fetchMock);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain(':streamGenerateContent?');
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.tools).toEqual([{ googleSearch: {} }]);
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'سعر الدولار' }] }]);
    expect(onDelta.mock.calls).toEqual([[answer]]);
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({
      text: answer,
      sources: [
        { uri: redirect, title: 'البنك المركزي' },
        { uri: 'https://example.org/rate', title: 'example.org' },
      ],
    }));
  });

  it('keeps grounding enabled for the JSON fallback and extracts its citations', async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ candidates: [{
        ...textCandidate,
        groundingMetadata: { groundingChunks: [{ web: { uri: redirect, title: 'المصدر' } }] },
      }] }));

    const { onDone } = await runSearch(fetchMock);

    expect(fetchMock.mock.calls[1][0]).toContain(':generateContent?');
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).tools).toEqual([{ googleSearch: {} }]);
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({
      text: answer,
      sources: [{ uri: redirect, title: 'المصدر' }],
    }));
  });

  it.each([
    [undefined, 'تعذّر الحصول على نتائج بحث موثّقة. جرّب البحث مرة أخرى.'],
    [{ groundingChunks: null, webSearchQueries: [null, 1, '  '] }, 'تعذّر الحصول على نتائج بحث موثّقة. جرّب البحث مرة أخرى.'],
    [{ webSearchQueries: [' سعر الدولار '] }, 'لم يُرجع البحث مصادر قابلة للتحقق. جرّب إعادة صياغة السؤال.'],
  ])('shows a retry message when metadata has no usable sources (%j)', async (groundingMetadata, text) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(stream({ ...textCandidate, groundingMetadata }));
    const { onDelta, onDone } = await runSearch(fetchMock);

    expect(onDelta.mock.calls).toEqual([[text]]);
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ text, sources: [] }));
  });
});
