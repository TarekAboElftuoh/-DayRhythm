import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const javaDir = 'native/android-webkit/app/src/main/java/app/dayrhythm/mobile';
const winDir = 'native/windows-dotnet';

/** Optional in TypeScript, not implemented by any current APK; the page falls back. Listed so it stays deliberate. */
const NOT_IN_APK = ['getQuickOverlayPayload', 'getScreenShieldCapability', 'setDarkRoomAdaptation'];

const arity = (params: string) => params.split(',').map((p) => p.trim()).filter(Boolean).length;

function javaMethods(file: string): Map<string, number> {
  const found = read(`${javaDir}/${file}`).matchAll(/@JavascriptInterface\s+public\s+\w+\s+(\w+)\(([^)]*)\)/g);
  return new Map([...found].map((m) => [m[1], arity(m[2])]));
}

function tsMembers(): Map<string, number> {
  const source = read('src/services/nativeBridgeTypes.ts');
  const body = source.slice(source.indexOf('interface AndroidNativeBridge'), source.indexOf('interface AndroidScreenShieldStatus'));
  const found = body.matchAll(/(\w+)\?:\s*\(([\s\S]*?)\)\s*=>/g);
  return new Map([...found].map((m) => [m[1], arity(m[2])]));
}

describe('JS to Android bridge', () => {
  const java = javaMethods('DayRhythmJsBridge.java');
  // Android WebView picks a method by argument count, so a mismatch is a silent "method not found".
  it('every declared method exists in Java with the same argument count', () => {
    const problems = [...tsMembers()].filter(([name, count]) => !NOT_IN_APK.includes(name) && java.get(name) !== count);
    expect(problems.map(([name, count]) => `${name}: ts ${count}, java ${java.get(name)}`)).toEqual([]);
    expect(tsMembers().size).toBeGreaterThan(40);
  });

  it('the allow list holds only methods Java really lacks', () => {
    expect(NOT_IN_APK.filter((name) => java.has(name))).toEqual([]);
  });
});

describe('JS to Windows bridge', () => {
  const host = readdirSync(winDir).filter((f) => f.endsWith('.cs')).map((f) => read(`${winDir}/${f}`)).join('\n');
  const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [`${dir}/${e.name}`] : []);
  const posted = new Set<string>();
  for (const file of sources('src')) {
    const code = read(file);
    if (!/getWindowsWebView|chrome\??\.webview|webviewBridge/.test(code)) continue;
    for (const m of code.matchAll(/type:\s*'([a-z][\w-]*|screenShield\w+)'/gi)) posted.add(m[1]);
  }

  it('every message type the page posts to the host is named in the C# code', () => {
    // 'message' is the DOM event name the same files listen on, not a posted type.
    const unknown = [...posted].filter((type) => type !== 'message' && !host.includes(`"${type}"`));
    expect(unknown).toEqual([]);
    expect(posted.has('native-alert')).toBe(true);
  });
});
