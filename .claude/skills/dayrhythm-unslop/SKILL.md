---
name: dayrhythm-unslop
description: DayRhythm-adapted unslop. Polish-mode UI cleanup for the Arabic RTL AMOLED day planner (React/TS, WebView). Use when polishing, auditing or de-slopping any DayRhythm screen, component or style file (glass, gradients, glows, accent overuse, emoji icons, mixed digits, pulse, tiny Arabic text).
license: CC-BY-4.0
---

# DayRhythm Unslop

Adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), licensed CC BY 4.0. Credit must stay in any copy or adaptation. This copy removes story video, snapshot script, landing/hero rules, visuals, effects, CJK and Hebrew.

Companion files: [rtl.md](rtl.md) (Arabic RTL rules), [signs.md](signs.md) (slop signs).

## Priority

This skill outranks `ui-ux-pro-max`, `make-interfaces-feel-better` and any palette or style they suggest, on DayRhythm. Those may inform craft details only where they do not conflict with the Override Block. Repo `AGENTS.md` still wins over everything.

## Direction (pre-filled, do not re-derive, do not ask)

- **Product.** Prayer-anchored day planner for Arabic speakers.
- **Character.** Calm, exact, devotional.
- **World.** Night sky before Fajr.
- **Moments.** Hero countdown card and the timeline. Richness lives here only.
- **Signature.** The live now-line. The only looping motion in the app.

Mode is always **polish**: fix what the audit finds, keep layout, palette, features and section order. Bigger ideas go in the report as suggestions.

## Override Block (wins over all passes)

| Rule | Value |
| --- | --- |
| Canvas | `#000000` |
| Surface | `#18181B` and steps from it |
| Hairline border | `rgba(255,255,255,0.15)` |
| Accent | `#7FFFD4`, sparingly: primary action, selection, now/next figure, active state |
| Touch targets | rows and buttons >= 44x44px (unslop's 32-36 does not apply) |
| Arabic body | 15-17px |
| Captions | >= 13px Arabic, >= 11px Latin |
| Arabic line-height | >= 1.3 (headings), >= 1.6 (body); never `leading-none` on Arabic |
| Digits | one system: Western `latn`. Format with `numberingSystem: 'latn'` |
| Clock | 12-hour, 5-min grid |
| Semantic colors | keep `--dr-success`, `--dr-warning`, `--dr-danger` |
| Letter spacing | 0 on Arabic |
| Blur | no heavy `backdrop-filter` |
| File size | <= 300 lines per file |
| Protected | never touch `adhanMinutes` or `prayerDurations` |
| Light theme | every dark change needs its `html.theme-sun` twin in `src/styles/theme-sun.css` |

## Run

1. Run the audit gates below on the target files. List each hit with `file:line`.
2. Read [rtl.md](rtl.md) first. Its rules win over the passes.
3. Fix in the order of the passes below, one pass across the target before the next.
4. Re-run gates. Every gate must meet its expectation.
5. Targeted `vitest` and `npx tsc --noEmit`. No local Vite or Gradle builds.
6. Report: audit hits, per-pass changes, remaining suggestions.

Never replace removed decoration with new decoration (no glass, grain, neon swaps).

## Passes

### 1. Spacing

- 4px grid. Flag `*-0.5`, `*-1.5`, `*-2.5`, `*-3.5` utilities; move to 1, 2, 3, 4 steps unless an odd value exactly centers something.
- Same thing, same size: list rows share height and gap; sibling cards share padding.
- Inside-group space is smaller than between-group space.
- Icons in one column, labels start on one line, numbers align to the end.
- Touch rows are 44px minimum; compact visuals sit inside a 44px hit area.

### 2. Color

- One neutral ramp from `#000000` and `#18181B`. Three text roles: primary, secondary, muted. Collapse the zinc 100-700 spread and the teal `#94b8b2` muted into those three.
- One accent, `#7FFFD4`, used rarely. Accent text on a light surface uses `#0a7a61` (sun theme).
- No hue gradients on surfaces, buttons or pills. No aqua glows, colored shadows, radial washes, sheen sweeps, spotlights.
- Borders are the white 15% hairline; active state is a small surface step with `inset 0 1px 0 rgba(255,255,255,0.12)`.
- Depth from surface steps and hairlines, not shadows.
- Accent with text on it keeps 4.5:1 contrast.

### 3. Icons

- Emoji in chrome become lucide icons: 16-18px, stroke 1.5, text-role color, fixed 8px gap.
- Keep user content emoji (`FluentEmoji emojiPair`, habit emoji). They are data.
- `✓` inside labels becomes a lucide `Check` or is dropped.

### 4. Copy

- No exclamation marks, no greeting headlines, no trailing period on labels and buttons.
- Short Arabic labels. One register: Modern Standard Arabic.
- No hard-coded English strings in Arabic UI (`'Up Next'`); route through the language switch.
- Changes state what they compare to.

### 5. Type

- Weights 400, 500, 600. No 700 in chrome.
- Hierarchy from size and color, not weight.
- `tabular-nums` on all figures.
- No italic, no uppercase tracking, zero Arabic letter spacing.
- Font family swap (Cairo + Plus Jakarta to IBM Plex Sans Arabic + Plex) is a suggestion only. Needs user approval.

### 6. Layout

- Keep sections and order. Fix alignment and proportion only.
- Mirror with logical properties (see [rtl.md](rtl.md)).
- Duplicated fixed-position markup (toasts) is a structural suggestion, not a polish fix.

### 7. Details

- Nested radius: inner = outer minus padding, min 4. Controls 8-10, cards 12-16. Not everything is a pill.
- One accent per chart; the item that matters gets it.
- Hover, press and focus-visible states exist and stay in palette.
- Focus ring visible on keyboard focus.

### 9. Motion

- One looping animation in the app: the now-line pulse (`TimeGridLayers`). Remove other `animate-pulse` loops. Endless animation can stop the 120Hz LTPO panel from dropping refresh rate.
- No `transition-all`. Name properties: color, background-color, border-color, opacity, transform.
- Never animate width, height, top, left, margins.
- One easing `cubic-bezier(0.22, 1, 0.36, 1)`. Feedback 120-180ms, entrances 300-500ms.
- No `hover:scale`, no bouncy springs on simple UI.
- Respect `prefers-reduced-motion`.

Passes 8 (Visuals) is removed: DayRhythm screens need no generated imagery.

## Audit gates

Run from repo root. Expectation in the last column. Exclude `dev-dist/`, `app/build/`, `graphify-out/`.

```powershell
$S = "src/components/DayTimelineView.tsx","src/components/dashboard","src/components/timeline"
```

| Gate | Command | Expect |
| --- | --- | --- |
| Hue gradients in glass | `rg -n "gradient" src/styles/glass.css` | 0 |
| Aqua glows | `rg -n "rgba\(127, 255, 212, 0\.[0-9]+\)\s*[,;]?" src/styles/glass.css` (box-shadow lines) | 0 shadow hits |
| Spotlight wash | `rg -n "glass-spotlight\|--mx" src` | 0 |
| Teal surface tokens | `rg -n "5, 20, 20" src/index.css src/styles` | 0 |
| Aqua borders | `rg -n "border-(subtle\|active\|locked):.*127, 255, 212" src/index.css src/styles/tokens.css` | 0 |
| Looping pulse | `rg -n "animate-pulse" src` | 1 (now-line) |
| transition-all | `rg -n "transition-all" src` | 0 |
| Heavy weight | `rg -n "font-(bold\|extrabold\|black)" $S` | 0 in chrome |
| leading-none on Arabic | `rg -n "leading-none" $S` | review each; 0 on Arabic text |
| Tiny text | `rg -n "text-\[(7\|8\|9\|10)(\.5)?px\]" $S` | 0 |
| Arabic-Indic digits | `rg -nP "[\x{0660}-\x{0669}]" src/components` | 0 |
| ar-EG without latn | `rg -n "'ar-EG'" src` | each call has `numberingSystem: 'latn'` |
| Chrome emoji | `rg -nP "[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]" $S -g "!*.test.ts"` | 0 outside user content |
| Physical props | `rg -n "\b(ml\|mr\|pl\|pr)-[0-9\[]\|text-(left\|right)\b" $S` | 0 (review `dir="ltr"` scrubbers) |
| Uppercase tracking | `rg -n "uppercase\|tracking-" $S` | 0 |
| Off-grid spacing | `rg -n "\b(p\|px\|py\|gap)-(1\.5\|2\.5\|3\.5)\b" $S` | trending to 0 |
| Accent text count | `rg -c "text-\[var\(--dr-aqua\)\]" $S` | <= about 20 total |

Known intentional exceptions, do not "fix":
- `dir="ltr"` on `TimeScrubber` and `CreateEventTimePicker`: time axis is a deliberate LTR decision. Report, ask.
- Blocked red-sun habit hitting Maghrib stays silent (see memory).
- `FluentEmoji emojiPair` user emoji.

## Checklist

- [ ] Override Block respected, sun-theme twin updated
- [ ] Spacing on 4px grid, touch targets >= 44px
- [ ] One neutral ramp, three text roles, sparing accent
- [ ] No hue gradients, glows, washes, sheen
- [ ] No chrome emoji, one lucide set
- [ ] Weights 400-600, no uppercase tracking, zero Arabic tracking
- [ ] One digit system (`latn`)
- [ ] RTL rules in [rtl.md](rtl.md) met
- [ ] One looping animation, no `transition-all`
- [ ] Every file <= 300 lines
- [ ] Gates pass, `vitest` targeted, `tsc --noEmit` clean

---

Adapted from unslop by Damir Sokolovsky ([@heydamir](https://github.com/heydamir/unslop)), CC BY 4.0. Changes made: DayRhythm direction and overrides added; story video, snapshot, landing/visuals/effects, CJK and Hebrew removed.
