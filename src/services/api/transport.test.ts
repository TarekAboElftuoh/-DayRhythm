import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({
  loads: 0,
  checkGeminiStatus: vi.fn(),
  apiStreamGeminiChatClient: vi.fn(),
  apiStreamGeminiMapsClient: vi.fn(),
  apiStreamGeminiSearchClient: vi.fn(),
}));
vi.mock('../geminiClient', () => {
  client.loads += 1;
  return client;
});

import { apiFetchJson, apiFetchStream, checkGeminiStatus, getSavedCloudApiUrl } from './transport';

const handlers = () => ({ onDelta: vi.fn(), onDone: vi.fn(), signal: new AbortController().signal });

beforeEach(() => vi.clearAllMocks());

describe('Gemini client loading', () => {
  it('stays unloaded until a Gemini call is made', async () => {
    getSavedCloudApiUrl();
    expect(client.loads).toBe(0);
    client.checkGeminiStatus.mockResolvedValue({ ok: true });
    await expect(checkGeminiStatus(true)).resolves.toEqual({ ok: true });
    expect(client.checkGeminiStatus).toHaveBeenCalledWith(true);
    expect(client.loads).toBe(1);
  });

  it('routes chat, maps and search with the caller\'s own handlers', async () => {
    const h = handlers();
    client.apiStreamGeminiChatClient.mockResolvedValue(true);
    client.apiStreamGeminiMapsClient.mockResolvedValue(true);
    client.apiStreamGeminiSearchClient.mockResolvedValue(false);
    await expect(apiFetchStream('/api/chat/stream', { message: 'hi' }, h)).resolves.toBe(true);
    await expect(apiFetchStream('/api/maps/stream', { query: 'cafe' }, h)).resolves.toBe(true);
    await expect(apiFetchStream('/api/search/stream', { query: 'news' }, h)).resolves.toBe(false);
    expect(client.apiStreamGeminiChatClient).toHaveBeenCalledWith({ message: 'hi' }, h);
    expect(client.apiStreamGeminiMapsClient).toHaveBeenCalledWith({ query: 'cafe' }, h);
    expect(client.apiStreamGeminiSearchClient).toHaveBeenCalledWith({ query: 'news' }, h);
  });

  it('passes client errors through unchanged', async () => {
    const error = new DOMException('Aborted', 'AbortError');
    client.apiStreamGeminiChatClient.mockRejectedValue(error);
    await expect(apiFetchStream('/api/chat', { message: 'hi' }, handlers())).rejects.toBe(error);
  });

  it('still maps the status probe to an HTTP-style result', async () => {
    client.checkGeminiStatus.mockResolvedValue({ ok: false });
    await expect(apiFetchJson('/api/gemini/status')).resolves.toEqual({ ok: false, status: 503, data: { ok: false } });
  });
});

describe('startup chunk', () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(import.meta.dirname, '../..', rel), 'utf8');

  it.each([
    ['services/api/transport.ts', /^import .*from '\.\.\/(?:geminiClient|gemini\/(?!config'))/m],
    ['components/dashboard/MedicationsCard.tsx', /^import (?!type).*\/MedEditorSheet'/m],
    ['components/dashboard/MedicationItemCard.tsx', /^import (?!type).*\/MedDetailSheet'/m],
    ['components/dashboard/ScheduleAndTasksCard.tsx', /^import (?!type).*\/(?:TaskSheetModal|TasksTabPanel|TomorrowTimeline|TomorrowSpecialTimeline)'/m],
    ['components/dashboard/TodayScheduleList.tsx', /^import (?!type).*\/(?:FreeGapActionSheet|MedDoseSheet)'/m],
    ['components/DayTimelineView.tsx', /^import (?!type).*\/(?:BlockEditorSheet|CascadeReplanSheet|TimelineSheets)'/m],
    ['app/useSettingsPatchHandler.ts', /^import (?!type).*(?:settingsPatchValidator|applySettingsExtras)'/m],
    ['app/AppMainTabs.tsx', /^import (?!type).*settingsPatch\/deviceExtras'/m],
    ['app/useAiRuntimeActions.ts', /^import (?!type).*\/ai\/actions\//m],
    ['app/useDriveSync.ts', /^import (?!type).*\/hydrateDriveBackup'/m],
  ])('%s does not statically import its deferred code', (file, staticImport) => {
    expect(read(file)).not.toMatch(staticImport);
  });

  it('splits Firestore ahead of the catch-all Firebase vendor chunk', () => {
    const viteConfig = fs.readFileSync(path.resolve(import.meta.dirname, '../../..', 'vite.config.ts'), 'utf8');
    const firestoreIdx = viteConfig.indexOf("name: 'vendor-firebase-firestore'");
    const firebaseIdx = viteConfig.indexOf("name: 'vendor-firebase'");
    expect(firestoreIdx).toBeGreaterThan(-1);
    expect(firebaseIdx).toBeGreaterThan(firestoreIdx);
  });
});
