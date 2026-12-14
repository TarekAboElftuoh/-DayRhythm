import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..');

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTsx(full, out);
    else if (entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

const TARGET_FILES = [
  ...walkTsx(path.join(ROOT, 'components', 'tasks')),
  ...walkTsx(path.join(ROOT, 'components', 'timeline')),
  path.join(ROOT, 'components', 'dashboard', 'HabitsSection.tsx'),
  path.join(ROOT, 'components', 'dashboard', 'HabitRow.tsx'),
  path.join(ROOT, 'components', 'pip', 'CapsulePopover.tsx'),
  path.join(ROOT, 'components', 'pip', 'CapsuleInlineSurface.tsx'),
  path.join(ROOT, 'components', 'SpecialFastPrompt.tsx'),
  path.join(ROOT, 'components', 'gemini', 'ChatComposer.tsx'),
  path.join(ROOT, 'components', 'gemini', 'ProposalActionLists.tsx'),
  path.join(ROOT, 'overlay', 'QuickOverlayRoot.tsx'),
  ...['HeroPrayerStrip.tsx', 'FocalHeroCard.tsx'].map((f) => path.join(ROOT, 'components', 'dashboard', f)),
  ...['SunlightCard.tsx', 'SpecialFastPrompt.tsx', 'AlertCard.tsx', 'AlertCardLarge.tsx'].map((f) => path.join(ROOT, 'components', f)),
];

// Matches raw JSX expression children like `{item.emoji}` or `{task.emoji ? ...}` outside JSX prop assignments `emoji={...}`.
const RAW_EMOJI_CHILD_RE = /(?<![=\w])\{[\w.]+\.emoji(?:Pair)?\}/;

describe('emojiRenderGuard source scan', () => {
  it('has zero raw {x.emoji} or {x.emojiPair} JSX renders in unified Fluent 3D components', () => {
    const violations: string[] = [];
    for (const file of TARGET_FILES) {
      const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (RAW_EMOJI_CHILD_RE.test(line)) {
          violations.push(`${path.relative(ROOT, file)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it('keeps decorative emoji out of the prayer strip', () => {
    const src = fs.readFileSync(path.join(ROOT, 'components', 'dashboard', 'HeroPrayerStrip.tsx'), 'utf8');
    expect(src).not.toContain('<FluentEmoji');
    expect(src).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('has zero raw literal 🧲 JSX text in HabitsSection and HabitRow', () => {
    for (const rel of ['components/dashboard/HabitsSection.tsx', 'components/dashboard/HabitRow.tsx']) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      const rawMagnet = src.split(/\r?\n/).filter((l) => l.includes('🧲') && !l.includes('FluentEmoji'));
      expect(rawMagnet, rel).toEqual([]);
    }
  });
});
