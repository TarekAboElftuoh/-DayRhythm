import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AiPackState, AiPackStatus } from '../../../ai/native/aiBridgeTypes';
import { applyPackProgress, sumInstalledBytes, type UseAiPacksResult } from '../../../hooks/useAiPacks';
import { AiPackRow } from './AiPackRow';
import { LocalAiSectionView } from './LocalAiSection';
import { buildDefaultStatus, formatBytes, HOST_COPY, PACK_CATALOG } from './packCopy';

function makeModel(overrides: Partial<UseAiPacksResult> = {}): UseAiPacksResult {
  const packs: Record<string, AiPackStatus> = {};
  for (const meta of PACK_CATALOG) packs[meta.packId] = buildDefaultStatus(meta);
  return {
    hostStatus: 'ready',
    platform: 'android',
    freeDiskBytes: 41 * 1024 * 1024 * 1024,
    usedBytes: 118 * 1024 * 1024,
    packs,
    allowMetered: false,
    setAllowMetered: vi.fn(),
    download: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    verify: vi.fn(),
    remove: vi.fn(),
    ...overrides,
  };
}

describe('LocalAiSectionView and AiPackRow', () => {
  it('shows browser-only message without action buttons on plain browser', () => {
    const html = renderToStaticMarkup(React.createElement(LocalAiSectionView, { model: makeModel({ hostStatus: 'browser' }) }));
    expect(html).toContain(HOST_COPY.browserOnly);
    expect(html).not.toContain('<button');
  });

  it('shows update prompt without action buttons on old native app', () => {
    const html = renderToStaticMarkup(React.createElement(LocalAiSectionView, { model: makeModel({ hostStatus: 'outdated' }) }));
    expect(html).toContain(HOST_COPY.outdatedNative);
    expect(html).not.toContain('<button');
  });

  it('keeps Packs 3 and 4 marked comingSoon with no download buttons', () => {
    const html = renderToStaticMarkup(React.createElement(LocalAiSectionView, { model: makeModel() }));
    expect(html).toContain('data-pack-id="llm-qwen35-4b"');
    expect(html).toContain('المساعد المحلي Qwen3.5-4B');
    expect(html).toContain('2.74 GB');
    expect(html).toContain('التحكم في المنبه بصوتك');
    expect(html).toContain('الإملاء المصري');
    expect(html).toContain('قريباً');
    expect(html).toContain('41 GB');
    expect(html).toContain('118 MB');
  });

  it('renders all 8 pack states with the required actions', () => {
    const meta = PACK_CATALOG[0];
    const cases: Array<{ state: AiPackState; expectText: string[]; forbidText?: string[]; errorCode?: AiPackStatus['errorCode'] }> = [
      { state: 'absent', expectText: ['تنزيل'], forbidText: ['إيقاف مؤقت'] },
      { state: 'queued', expectText: ['إيقاف مؤقت', 'إلغاء', 'في الانتظار'] },
      { state: 'downloading', expectText: ['إيقاف مؤقت', 'إلغاء', '62%'] },
      { state: 'paused', expectText: ['استكمال', 'حذف', 'متوقف مؤقتاً'] },
      { state: 'verifying', expectText: ['جارٍ التحقق'], forbidText: ['تنزيل', 'حذف', 'إيقاف مؤقت'] },
      { state: 'ready', expectText: ['جاهز', 'فحص', 'حذف'] },
      { state: 'corrupt', expectText: ['إعادة التنزيل', 'حذف', 'فشل التحقق'], errorCode: 'hash_mismatch' },
      { state: 'error', expectText: ['حاول تاني', 'حذف', 'المساحة غير كافية'], errorCode: 'no_space' },
    ];

    for (const c of cases) {
      const status: AiPackStatus = {
        packId: meta.packId,
        version: '1.0.0',
        state: c.state,
        bytesDone: 62_000_000,
        bytesTotal: 100_000_000,
        installedBytes: c.state === 'ready' ? 100_000_000 : 0,
        errorCode: c.errorCode,
      };
      const html = renderToStaticMarkup(
        React.createElement(AiPackRow, {
          meta,
          status,
          onDownload: vi.fn(),
          onPause: vi.fn(),
          onResume: vi.fn(),
          onVerify: vi.fn(),
          onDelete: vi.fn(),
        }),
      );
      for (const t of c.expectText) expect(html, `state=${c.state} missing ${t}`).toContain(t);
      for (const f of c.forbidText ?? []) expect(html, `state=${c.state} should not contain ${f}`).not.toContain(f);
    }
  });

  it('updates pack progress map and computes installed bytes cleanly', () => {
    const initial = makeModel().packs;
    const updated = applyPackProgress(initial, {
      packId: 'llm-qwen35-4b',
      version: '1.0.0',
      state: 'ready',
      bytesDone: 2_740_937_888,
      bytesTotal: 2_740_937_888,
      installedBytes: 2_740_937_888,
    });
    expect(sumInstalledBytes(updated)).toBe(2_740_937_888);
    expect(formatBytes(2_740_937_888, 'llm-qwen35-4b')).toBe('2.74 GB');
  });
});
