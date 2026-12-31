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

  it('never repositions body for a drawer: that redraws the full-page layer', () => {
    expect(motionCss).toMatch(/body\[data-scroll-locked\]\s*\{[^}]*position:\s*static !important/);
  });

  it('keeps app-root, main and the tab wrapper flex on every tab, so no layer is rebuilt on a switch', () => {
    expect(read('app/AppShell.tsx').match(/'app-root [^']*flex flex-col[^']*'/g)).toHaveLength(2);
    expect(read('app/AppShell.tsx')).toMatch(/<main className=\{`flex flex-col /);
    expect(read('app/AppMainTabs.tsx')).toMatch(/<div ref=\{tabsRef\} className="relative flex min-w-0 flex-col">/);
    const rootRules = [...read('components/GeminiAssistantView.css').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, selector]) => /\.app-root:has\([^)]*\)\s*$|> main:has\([^)]*\)\s*$/.test(selector));
    expect(rootRules.length).toBeGreaterThanOrEqual(2);
    expect(rootRules.filter(([, , body]) => /display\s*:/.test(body))).toEqual([]);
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

  it('shows the new tab at full strength and fades only the leaving one', () => {
    const tabs = read('app/AppMainTabs.tsx');
    expect(tabs).toContain('initial={false}');
    expect(tabs).not.toMatch(/initial=\{\{\s*opacity: 0/);
    expect(tabs).toContain('top-[var(--dr-tab-shift,0px)]');
    for (const list of ['TodayScheduleList', 'TomorrowSpecialTimeline']) {
      expect(read(`components/dashboard/${list}.tsx`), list).not.toMatch(/opacity: 0/);
    }
  });

  it('fades a sheet once, with its backdrop', () => {
    const panels = read('components/ui/modalMotion.ts').split('sheet: reduce')[1];
    expect(panels).toContain('transform: slide(');
    expect(panels).not.toContain('opacity');
    // The dialog's own props: `opacity` belongs to the full-screen backdrop around it.
    const twice = offenders(/<m\.div(?:(?!<m\.div)[\s\S])*?aria-modal="true"(?:(?!<m\.div)[\s\S])*?initial=\{\{[^}]*opacity: 0/, (f) => f.endsWith('.tsx'));
    expect(twice).toEqual([]);
  });

  it('slides a sheet on the phone without growing it, and keeps its light inside the rounded corners', () => {
    expect(read('components/ui/modalMotion.ts')).toContain('phone ? [slide(20), slide(12)]');
    expect(read('components/timeline/BlockEditorSheet.tsx')).not.toMatch(/initial=\{\{[^}]*scale/);
    expect(read('styles/horizon-sweep.css')).toMatch(/\[data-sweep-scope="modal"\]\[data-sweep="run"\]::after\s*\{\s*--dr-sweep-angle: 98deg/);
    const leaky = files.filter((f) => f.endsWith('.tsx'))
      .flatMap((f) => [...read(f).matchAll(/panelClassName="([^"]*)"/g)].filter(([, c]) => /rounded/.test(c) && !/overflow-/.test(c)).map(() => f));
    expect(leaky).toEqual([]);
  });

  it('opens the time ruler on its time instead of flying there from midnight', () => {
    const ruler = read('components/timeline/TimeScrubber.tsx');
    expect(ruler).toContain('useMotionValue(toX(startMin))');
    expect(ruler).toContain('absolute inset-y-0 left-1/2');
    expect(read('components/timeline/useBlockEditorDraft.ts')).not.toContain('useEffect');
  });

  it('has the event sheet ready before a free gap hands over to it', () => {
    expect(read('components/DashboardView.tsx')).toMatch(/runWhenIdle\(\(\) => \{\s*for \(const load of \[preloadCreateEvent, preloadHabitForm\]\)/);
  });

  it('gives a tab its new height at once', () => {
    expect(read('components/dashboard/ScheduleAndTasksCard.tsx')).toContain("(isSplit ? 'split' : 'single')");
  });

  it('measures the bottom-nav pill inside its fixed bar, not on the page', () => {
    const nav = read('components/TopBar.tsx').split('<m.nav')[1].split('className')[0];
    expect(nav).toMatch(/layoutRoot[\s\S]*layoutScroll/);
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
