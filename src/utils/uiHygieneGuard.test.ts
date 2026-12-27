import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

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
  'styles/widget-glass-shimmer.css',
]);

const LEGACY_DIGIT_ALLOWLIST = new Set([
  'components/ui/scrub/scrubMath.ts',
]);

const BANNED_PATTERN_RE = /backdrop-filter|backdrop-blur|transition-all|\bsetInterval\b/;
const ARABIC_INDIC_DIGIT_RE = /[\u0660-\u0669]/;
const SUB_11PX_TEXT_RE = /text-\[(?:[789]|10)px\]/;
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

  it('forbids backdrop-filter, backdrop-blur, transition-all, and setInterval', () => {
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

  it('forbids sub-11px Tailwind text utilities (text-[7-10px])', () => {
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
