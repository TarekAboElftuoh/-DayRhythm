import fs from 'node:fs';
import path from 'node:path';
import type React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary';

type Node = { type?: unknown; props?: { children?: unknown; onClick?: () => void } };
function nodes(node: unknown, out: Node[] = []): Node[] {
  if (Array.isArray(node)) node.forEach((child) => nodes(child, out));
  else if (node && typeof node === 'object') {
    out.push(node as Node);
    nodes((node as Node).props?.children, out);
  }
  return out;
}

const STACK = 'Error: boom\n    at App (main.js:1:2)';
const writeText = vi.fn<(text: string) => Promise<void>>();

function crashed(): ErrorBoundary {
  const boundary = new ErrorBoundary({ children: null });
  boundary.setState = (next: unknown) => { Object.assign(boundary.state, next); };
  boundary.setState({ hasError: true, errorMessage: 'boom', errorDetails: STACK });
  return boundary;
}
const html = (b: ErrorBoundary) => renderToStaticMarkup(b.render() as React.ReactElement);
const clickCopy = (b: ErrorBoundary) => nodes(b.render())
  .find((n) => n.type === 'button' && renderToStaticMarkup(n as React.ReactElement).includes('نسخ تفاصيل الخطأ'))!.props!.onClick!();

describe('ErrorBoundary crash details', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('shows a selectable stack trace and a 44px copy button', () => {
    const out = html(crashed());
    expect(out).toMatch(/<pre[^>]*class="select-text /);
    expect(out).toMatch(/<button[^>]*class="min-h-11[^>]*>(?:(?!<\/button>).)*نسخ تفاصيل الخطأ/);
  });

  it('copies the stack trace with brief feedback', async () => {
    const boundary = crashed();
    clickCopy(boundary);
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith(STACK);
    expect(html(boundary)).toContain('تم النسخ');
    await vi.advanceTimersByTimeAsync(2000);
    expect(html(boundary)).toContain('نسخ تفاصيل الخطأ');
  });

  it('says so when the clipboard refuses', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    const boundary = crashed();
    clickCopy(boundary);
    await vi.advanceTimersByTimeAsync(0);
    expect(html(boundary)).toContain('تعذر النسخ');
  });
});

describe('shell keyboard and copy access', () => {
  it('leaves Tab, copy and the context menu to the browser', () => {
    const root = path.resolve(import.meta.dirname, '../..');
    const main = fs.readFileSync(path.join(root, 'src/main.tsx'), 'utf8');
    const host = fs.readFileSync(path.join(root, 'native/windows-dotnet/WebViewHost.cs'), 'utf8');
    expect(main).not.toMatch(/'Tab'|'selectstart'|'copy'|'contextmenu'/);
    expect(host).not.toMatch(/Keys\.Tab|'Tab'|TabStop = false/);
  });
});
