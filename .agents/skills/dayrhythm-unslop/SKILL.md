---
name: dayrhythm-unslop
description: Polish-mode UI audit/cleanup for DayRhythm Arabic RTL AMOLED screens and styles.
license: CC-BY-4.0
---

# DayRhythm Unslop

Adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0. Companions: [rtl.md](rtl.md), [signs.md](signs.md).

## Priority & Direction
- Outranks `ui-ux-pro-max`/`make-interfaces-feel-better`; `AGENTS.md` wins over all.
- Calm, exact Arabic prayer planner (night sky before Fajr). Richness: hero countdown + timeline only. Signature: live now-line (only loop).
- **Polish mode**: keep layout, palette, features, order; report larger ideas.

## Override Block (non-AGENTS.md deltas)
- Hairline: `rgba(255,255,255,0.15)`; active inset: `inset 0 1px 0 rgba(255,255,255,0.12)`.
- Accent `#7FFFD4` sparingly (primary action, selection, now/next, active); sun accent `#0a7a61`; keep `--dr-success`/`warning`/`danger`; 4.5:1 contrast.
- Type: Ar body 15-17px, captions >=13px Ar / >=11px Lat; line-height >=1.3 heading / >=1.6 body (no `leading-none` on Ar); weights 400-600; `tabular-nums`; no italic/uppercase tracking.
- Digits: Western `latn` (`numberingSystem: 'latn'`). Mirror dark edits in `html.theme-sun` (`src/styles/theme-sun.css`).

## Run & Passes
Run gates (`file:line`) -> [rtl.md](rtl.md) -> fix in order (no new decoration) -> re-run gates + targeted `vitest` + `tsc --noEmit`.
1. **Spacing**: 4px grid (flag `*-0.5/1.5/2.5/3.5`); uniform rows; icons 1 col, labels start, figures end; >=44px hit area.
2. **Color**: `#000000`/`#18181B` neutral ramp; 3 text roles; no gradients, aqua glows, colored shadows, radial washes, sheen, spotlights.
3. **Icons**: chrome emoji -> lucide 16-18px stroke 1.5, 8px gap; keep user emoji (`FluentEmoji emojiPair`, habits); `✓` -> `Check` or drop.
4. **Copy**: MSA, short labels, no `!`/greetings/trailing `.`, no hardcoded English in Arabic UI.
5. **Type/Layout/Details**: size/color hierarchy (font swap = suggestion); logical CSS; duplicate toasts = suggestion; nested radius (`inner = outer - pad`, min 4; controls 8-10, cards 12-16); 1 accent/chart; visible focus ring.
6. **Motion**: 1 loop (`TimeGridLayers` now-line; drop other `animate-pulse` for 120Hz LTPO); animate `transform`/`opacity`/colors; `cubic-bezier(0.22,1,0.36,1)` (120-180ms/300-500ms); no `hover:scale`/springs; honor `prefers-reduced-motion`.

## Audit Gates
`$S = "src/components/DayTimelineView.tsx","src/components/dashboard","src/components/timeline"`

| Gate | Command | Expect |
| --- | --- | --- |
| Gradients | `rg -n "gradient" src/styles/glass.css` | 0 |
| Aqua glows | `rg -n "rgba\(127, 255, 212, 0\.[0-9]+\)" src/styles/glass.css` | 0 shadow |
| Spotlight | `rg -n "glass-spotlight\|--mx" src` | 0 |
| Teal tokens | `rg -n "5, 20, 20" src/index.css src/styles` | 0 |
| Aqua borders | `rg -n "border-(subtle\|active\|locked):.*127, 255, 212" src/index.css src/styles/tokens.css` | 0 |
| Pulse | `rg -n "animate-pulse" src` | 1 |
| transition-all | `rg -n "transition-all" src` | 0 |
| Heavy weight | `rg -n "font-(bold\|extrabold\|black)" $S` | 0 chrome |
| leading-none | `rg -n "leading-none" $S` | 0 on Ar |
| Tiny text | `rg -n "text-\[(7\|8\|9\|10)(\.5)?px\]" $S` | 0 |
| Indic digits | `rg -nP "[\x{0660}-\x{0669}]" src/components` | 0 |
| ar-EG latn | `rg -n "'ar-EG'" src` | all `latn` |
| Chrome emoji | `rg -nP "[\x{1F300}-\x{1FAFF}\x{2600}-\x{27BF}]" $S -g "!*.test.ts"` | 0 non-user |
| Physical CSS | `rg -n "\b(ml\|mr\|pl\|pr)-[0-9\[]\|text-(left\|right)\b" $S` | 0 (ex LTR) |
| Tracking | `rg -n "uppercase\|tracking-" $S` | 0 |
| Off-grid | `rg -n "\b(p\|px\|py\|gap)-(1\.5\|2\.5\|3\.5)\b" $S` | -> 0 |
| Accent count | `rg -c "text-\[var\(--dr-aqua\)\]" $S` | <= ~20 |

Keep: `dir="ltr"` on `TimeScrubber`/`CreateEventTimePicker`; silent blocked red-sun habit at Maghrib; `FluentEmoji emojiPair`.
