# DayRhythm Design System & Craft Guidelines

## Living Horizon + Ambient Glass

Use glass surfaces and hairline borders to define layers. Give the current
rhythm, primary action, and active navigation the clearest visual emphasis.

The live CSS token files are the single source of truth. See
`src/index.css` and `src/styles/tokens.css` for AMOLED tokens,
`src/styles/glass*.css` for glass treatments, and
`src/styles/theme-sun-tokens.css` and `src/styles/theme-sun.css` for Sun.

| Token | AMOLED | Sun |
|---|---|---|
| Canvas | `#000000` | `#F3F1EC` |
| Card surfaces | Smoked glass via `--bg-card` and `--bg-card-elevated` | `#FAF9F6` base card token, `#F7FAFB` glass cards |
| Tracks and locked surfaces | `--dr-track`, `--bg-locked` | `#EAE7E0` |
| Primary and muted text | `#FFFFFF`, `#94B8B2` | `#181A1F`, `#4A5058` |
| Surface boundaries | 1px hairline borders | 1px hairline borders |
| Accent | `#7FFFD4` | `#0B6E58` for accent text and controls on light surfaces |
| Surface and interaction tokens | | `--sun-elev-1` for elevation, `--sun-track` for tracks, `--sun-hover` for hover states |

Reserve success, caution, and destructive colors for their respective states.
Maintain at least 4.5:1 contrast for normal text.

## Emoji

Emoji that come from data (prayer, session, habit, task and alert glyphs) render through `FluentEmoji` or `EmojiText`. Fixed decorative glyphs in buttons, labels and toasts stay out; use lucide icons.

## Arabic RTL, typography, and time

- Design for Arabic RTL first. Use logical CSS properties and zero Arabic letter spacing.
- Show a 12-hour clock with Arabic AM/PM markers. Use 5-minute precision for scheduling and time selection.
- Use Western numerals (0–9) and tabular figures for clocks, countdowns, and counts. Isolate numbers with `<bdi>` and use `<bdi dir="ltr">` for Latin text, signed values, and numeric strings that need fixed left-to-right order.

## Mobile interaction and overlays

- Give mobile controls a touch area of at least 44 × 44px. Use a 28px edge guard and respect device safe areas on the 421 × 926 reference viewport.
- Portal overlays and modals with `createPortal(..., document.body)`. Support Predictive Back and keep overlay horizontal overflow clipping static.

## Motion and implementation

- Never add global selectors matching Tailwind classes or unlayered rules that override utilities.
- Treat `glass*.css`, token files, `sheetTokens.ts`, `press.css`, `GlassButton`, and `PcModalFrame` as high risk. Change at most one of these per commit.
- Never edit a visual or theme test in the same commit just to force a visual change to pass.
- Use named transition properties. Wildcard transitions and CSS backdrop effects, including blur, are prohibited.
- Use motion for spatial continuity and interaction feedback. Keep entrances short and respect reduced-motion preferences.
- Derive clock and countdown displays from timestamps. Display updates must never use repeating interval timers.
- Keep each file at or below 240 lines.
