import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(`native/windows-dotnet/${name}.cs`, 'utf8').replace(/\r/g, '');

describe('windows host resilience', () => {
  // Native audit P1-9.
  it('keeps everything running while Windows can still cancel a shutdown', () => {
    expect(read('TrayAndMenuController')).toContain('if (e.CloseReason != CloseReason.WindowsShutDown) ReleaseOnExit();');
    const ending = read('ScreenShieldManager').split('private void OnSessionEnding')[1].split('private void OnProcessExit')[0];
    expect(ending).not.toContain('_stopping = true');
    expect(ending).not.toContain('StopEffects');
  });

  // Native audit P1-10.
  it('arms the alert window timers before WebView2 is awaited', () => {
    const load = read('SecondaryScreenAlertForm').split('public async Task LoadAsync')[1];
    expect(load.indexOf('_readyGuard.Start()')).toBeLessThan(load.indexOf('await '));
    expect(load.indexOf('_autoClose.Start()')).toBeLessThan(load.indexOf('await '));
  });

  // Native audit P1-11.
  it('reports a page that cannot start', () => {
    expect(read('WebViewHost')).toContain('ReportWebViewFailure(ex, ++failures);');
    expect(read('MainForm.Failures')).toContain('WebView2RuntimeNotFoundException');
  });

  // Native audit P1-12.
  it('dims a monitor that appeared later and falls back per monitor', () => {
    expect(read('ScreenShieldBrightness')).toContain('_original.Ddc[id] = current;');
    expect(read('ScreenShieldManager')).toContain('float softwareDim = hardwareSupported ? 1f :');
  });
});
