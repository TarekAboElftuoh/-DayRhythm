import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { KIND_SURFACE } from '../components/timeline/kindMark';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');
const MAX_LINES = 240;

const UI_DIRS = ['components', 'overlay', 'capsule', 'styles'];

const EXTRA_WAVE_FILES = [
  'app/AppShellBanners.tsx',
  'app/computeTomorrowAlert.ts',
  'app/dayTaskActions.ts',
  'app/useBatteryGuardHandlers.ts',
  'app/useCreativeHandlers.ts',
  'app/useHabitHandlers.ts',
  'app/useQuietSanctuary.ts',
  'app/useSmartChargeAlertEffect.ts',
  'app/useWorkspaceActions.ts',
  'app/workspaceActionCopy.ts',
  'engines/i18n.ts',
  'engines/rhythm/habitAnchors.ts',
  'utils/appHelpers/googleActions.ts',
  'utils/appHelpers/storage.ts',
  'utils/appHelpers/welcomeMessage.ts',
];

// Pre-existing non-wave files frozen outside the UI polish wave.
// Never add UI wave files here.
const LEGACY_LINE_ALLOWLIST = new Set([
  'components/dashboard/useDayTasks.ts',
  'components/dashboard/useTimelineModel.ts',
  'components/dashboard/useTimelineMoves.ts',
  'components/gemini/sendChatTurn.ts',
]);

const LEGACY_PATTERN_ALLOWLIST = new Set([
  'components/gemini/useGeminiConnection.ts',
]);

const LEGACY_DIGIT_ALLOWLIST = new Set([
  'components/ui/scrub/scrubMath.ts',
]);

const BANNED_PATTERN_RE = /backdrop-filter|backdrop-blur|transition-all|transition(?:-property)?:\s*all\b|webgl2|\bsetInterval\b/i;
const ARABIC_INDIC_DIGIT_RE = /[\u0660-\u0669]/;
const SUB_11PX_TEXT_RE = /(?:text-\[|font-size:\s*)(?:\d|10)(?:\.\d+)?px\b/i;
const RAW_COLOR_RE = /\b(?:(?:bg|text)-(?:black|white)|(?:border|divide)-white)\b/;
const RAW_BACKGROUND_SELECTOR_RE = /\[\s*class\s*\*=\s*["'](?:bg|from)-\[#/;
// Stop at the variant's closing bracket so [&>button]:hover: stays valid.
const RAW_INTERACTION_RE = /active:scale-|\[&(?:[^\s[\]]|\[[^\]]*\])*:hover\b/;

function walkUiFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkUiFiles(full, out);
    else if (/\.(tsx?|css)$/.test(entry.name) && !entry.name.includes('.test.')) {
      out.push(full);
    }
  }
  return out;
}

function toRel(file: string): string {
  return path.relative(SRC_ROOT, file).split(path.sep).join('/');
}

const TARGET_FILES = [
  path.join(SRC_ROOT, 'index.css'),
  ...UI_DIRS.flatMap((dir) => walkUiFiles(path.join(SRC_ROOT, dir))),
  ...EXTRA_WAVE_FILES.map((rel) => path.join(SRC_ROOT, rel)),
];

describe('uiHygieneGuard source scan', () => {
  it('requires semantic colors, shared press and hover utilities, and root motion features', () => {
    const violations: string[] = [];
    for (const file of walkUiFiles(SRC_ROOT)) {
      const rel = toRel(file);
      const checkColors = rel !== 'components/lifeProfile/PrayerDurationControls.tsx';
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (
          (checkColors && RAW_COLOR_RE.test(line)) ||
          RAW_BACKGROUND_SELECTOR_RE.test(line) ||
          RAW_INTERACTION_RE.test(line) ||
          line.includes('MotionMaxScope')
        ) {
          violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('keeps UI wave files at or below 240 lines', () => {
    const violations: string[] = [];
    for (const file of TARGET_FILES) {
      const rel = toRel(file);
      if (LEGACY_LINE_ALLOWLIST.has(rel)) continue;
      const count = fs.readFileSync(file, 'utf8').split(/\r?\n/).length;
      if (count > MAX_LINES) violations.push(`${rel}: ${count} lines`);
    }
    expect(violations).toEqual([]);
  });

  it('forbids backdrop effects, blanket transitions, WebGL2 and setInterval', () => {
    const violations: string[] = [];
    for (const file of TARGET_FILES) {
      const rel = toRel(file);
      if (LEGACY_PATTERN_ALLOWLIST.has(rel)) continue;
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (BANNED_PATTERN_RE.test(line)) {
          violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('forbids Arabic-Indic digits (U+0660..U+0669)', () => {
    const violations: string[] = [];
    for (const file of TARGET_FILES) {
      const rel = toRel(file);
      if (LEGACY_DIGIT_ALLOWLIST.has(rel)) continue;
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (ARABIC_INDIC_DIGIT_RE.test(line)) {
          violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('forbids sub-11px text in CSS and Tailwind utilities', () => {
    const violations: string[] = [];
    for (const file of TARGET_FILES) {
      const rel = toRel(file);
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (SUB_11PX_TEXT_RE.test(line)) {
          violations.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });
});

function readStyle(name: string) {
  return fs.readFileSync(path.join(SRC_ROOT, 'styles', name + '.css'), 'utf8');
}

describe('visual foundation', () => {
  const index = fs.readFileSync(path.join(SRC_ROOT, 'index.css'), 'utf8');
  const glass = readStyle('glass');
  const sweep = readStyle('horizon-sweep');
  const widget = readStyle('widget-glass-shimmer');
  const press = readStyle('press');
  const styles = [
    index, glass, sweep, widget, press, readStyle('horizon'), readStyle('tokens'),
    readStyle('theme-sun'), readStyle('theme-sun-controls'), readStyle('theme-sun-tokens'),
  ].join('\n');

  it('reserves the elevated shade for dark sheets and dialogs', () => {
    expect(styles.match(/#09090b/gi)).toHaveLength(1);
    expect(readStyle('tokens')).toMatch(/html:not\(\.theme-sun\) :where\(\[aria-modal="true"\][^{]*\.aqua-sheet\)\s*{\s*--dr-modal-surface:\s*#09090B;/);
    expect(styles).not.toMatch(/#(?:070708|060e0c|071110|f3f1ec|faf9f6|f7fafb|0b6e58)\b|rgba?\(\s*5[,\s]+20[,\s]+20\b/i);
    expect(styles).toContain('--grid-past-veil: transparent;');
  });

  it('keeps opaque glass surfaces and hairline borders across themes', () => {
    expect(index).toContain('@import "./styles/glass.css"');
    expect(index).not.toContain('glass-buttons.css');
    expect(glass).toMatch(/\.glass-card,[^{]*\.glass-task\s*{\s*background: var\(--bg-card\);\s*border: 1px solid var\(--dr-hairline\)/);
    expect(glass).toMatch(/\.glass-bar\s*{\s*background: var\(--chrome-bg\);\s*border-block-end: 1px solid var\(--chrome-line\)/);
    expect(glass).toContain('border: 1px solid var(--dr-control-boundary)');
    expect(glass).toContain('border-color: var(--dr-control-rim)');
    expect(widget).toContain('background: var(--bg-surface)');
    expect(styles).not.toMatch(/gradient\(|background(?:-color)?:\s*color-mix\(/i);
    for (const [, selector, fill] of (glass + widget).matchAll(/([^{}]+){[^{}]*?background(?:-color)?:\s*([^;]+)/g)) {
      if (selector.trim().endsWith('.glass-switch__thumb')) continue;
      expect(fill, selector.trim()).toMatch(/^(?:transparent|var\(--(?:bg-card|chrome-bg|bg-surface|dr-modal-surface|dr-track)\))$/);
    }
  });

  it('keeps all timeline kinds on the same solid base with distinct markers', () => {
    for (const surface of Object.values(KIND_SURFACE)) {
      expect(surface.bgClass).toBe('bg-[var(--dr-kind-bg)]');
      expect(surface.borderClass).toBe('border-[var(--dr-kind-border)]');
    }
    expect(KIND_SURFACE.event.bar?.className).toBe('bg-[var(--dr-aqua)]');
    expect(KIND_SURFACE.habit.bar?.style?.backgroundImage).toContain('repeating-linear-gradient');
    expect(KIND_SURFACE.task.bar).toBeUndefined();
  });

  it('clips statically and restricts motion to explicit, reduced-motion-safe feedback', () => {
    for (const css of [glass, sweep, widget]) {
      expect(css).toMatch(/@layer components\s*{[\s\S]*?overflow-x:\s*clip;/);
    }
    expect(styles).not.toMatch(/data-ambient-sweep|--dr-amb-|glass-spotlight|infinite|animation-iteration-count/i);
    expect(widget).not.toMatch(/animation|@keyframes|::before|::after/);
    expect(sweep).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*{\s*\[data-sweep="run"\]::after\s*{[^}]*block-size: 1px;[^}]*animation: dr-sweep [^;]* 1 both;/);
    expect(sweep).not.toMatch(/\[data-sweep="run"\][^{]*{[^}]*(?:position: relative|overflow)/);
    expect(press).toContain('@media (prefers-reduced-motion: reduce)');
    expect(press).not.toMatch(/\bscale\b|transform:/);
  });
});
