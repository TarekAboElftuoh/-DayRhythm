import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** Each rule here removed a measured flicker (see the comments beside the code it guards). Fix the code, not the guard. */
const SRC = path.resolve(import.meta.dirname, '../..');
const JAVA = path.resolve(SRC, '../native/android-webkit/app/src/main/java/app/dayrhythm/mobile');

const files = fs.readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map((f) => f.split(path.sep).join('/'))
  .filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\.|\/test\//.test(f));
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const read = (f: string) => strip(fs.readFileSync(path.join(SRC, f), 'utf8'));
const java = (f: string) => strip(fs.readFileSync(path.join(JAVA, f), 'utf8'));
const offenders = (re: RegExp, pick = (_: string) => true) => files.filter((f) => pick(f) && re.test(read(f)));
const css = files.filter((f) => f.endsWith('.css')).map(read).join('\n');
const motionCss = read('styles/motion.css');

describe('no-flicker guards: CSS', () => {
  it('keeps backdrop blur, transition-all and press scaling out of the whole app', () => {
    expect(offenders(/backdrop-filter|backdropFilter|backdrop-blur|transition-all|transition:\s*all\b|active:scale-/)).toEqual([]);
  });

  it('never moves or clips a surface when its light sweep starts', () => {
    const bad = [...css.matchAll(/([^{}]*\[data-(?:ambient-)?sweep[^{}]*)\{([^{}]*)\}/g)]
      .filter(([, selector]) => selector.replace(/\([^)]*\)/g, (s) => s.replaceAll(',', ' ')).split(',').some((s) => /\[data-(?:ambient-)?sweep[\]=]/.test(s) && !s.includes('::')));
    expect(bad.map((m) => m[1].trim())).toEqual([]);
  });

  it('keeps the page in place under an open drawer', () => {
    expect(motionCss).toMatch(/@layer base\s*\{[^@]*body\[data-scroll-locked\]\s*\{\s*overflow:\s*clip !important/);
  });

  it('holds the last exit frame of every drawer, by attribute', () => {
    expect(motionCss).toMatch(/:is\(\[data-vaul-drawer\], \[data-vaul-overlay\]\)\[data-state='closed'\]\s*\{\s*animation-fill-mode: forwards !important/);
  });

  it('pauses every CSS animation in the background, pseudo-elements included', () => {
    expect(motionCss).toMatch(/html\[data-app-bg\] \*,\s*html\[data-app-bg\] \*::before,\s*html\[data-app-bg\] \*::after\s*\{\s*animation-play-state: paused !important/);
    expect(read('main.tsx')).toContain('startAppPowerLifecycle();');
  });
});

describe('no-flicker guards: motion', () => {
  it('slides dialogs on the compositor, not with per-frame y/x/scale writes', () => {
    const jsDriven = files.filter((f) => f.endsWith('.tsx') || f === 'components/ui/modalMotion.ts').filter((f) => {
      const s = read(f);
      if (!/\saria-modal=/.test(s) && !f.endsWith('modalMotion.ts')) return false;
      return [...s.matchAll(/initial(?:=\{|:\s)\{[^}]*\}/g)].some(([v]) => /\b(?:x|y|scale):/.test(v)) && !/willChange: 'transform'/.test(s);
    });
    expect(jsDriven).toEqual([]);
  });

  it('never animates the edge offsets of a fixed surface', () => {
    expect(offenders(/transition-\[[^\]]*\b(?:top|bottom|left|right|inset)\b/)).toEqual([]);
  });

  it('has no endless JS animation that the background pause cannot reach', () => {
    expect(offenders(/repeat:\s*Infinity|iterations:\s*Infinity|useAnimationFrame/)).toEqual([]);
  });
});

describe('no-flicker guards: Android host', () => {
  const main = java('MainActivity.java');

  it('pauses only this page, never the shared timers', () => {
    expect(main).toMatch(/void onPause\(\)[\s\S]*?webView\.onPause\(\)/);
    expect(main).toMatch(/void onResume\(\)[\s\S]*?webView\.onResume\(\)/);
    const all = fs.readdirSync(JAVA).filter((f) => f.endsWith('.java')).map(java).join('\n');
    expect(all).not.toMatch(/\.pauseTimers\(|preferredDisplayModeId|LAYER_TYPE_SOFTWARE/);
  });

  it('asks for the top refresh rate once the app counts as in front', () => {
    expect(main).toMatch(/isInForeground = true;[\s\S]*applyHighRefreshHint\(this, true\)/);
    expect(main).toMatch(/isInForeground = false;[\s\S]*applyHighRefreshHint\(this, false\)/);
  });

  it('keeps a downloaded web update for the next launch instead of reloading in use', () => {
    const auto = java('UpdateBannerController.java').split('void checkUpdatesOnResume()')[1].split('private void ')[0];
    expect(auto).toContain('downloadAndApplyWebOta');
    expect(auto).not.toMatch(/reloadFreshBundle|\.loadUrl|clearCache/);
  });

  it('opens on the saved theme colour, not on black', () => {
    const install = java('MainWebViewFactory.java');
    expect(install).not.toContain('Color.BLACK');
    expect(install).toMatch(/setBackgroundDrawable\([^;]*theme\.root/);
    expect(java('BridgeUiCalls.java')).toMatch(/setBackgroundDrawable\(/);
    expect(install.match(/setBackgroundColor\(theme\.root\)/g)).toHaveLength(2);
  });
});
