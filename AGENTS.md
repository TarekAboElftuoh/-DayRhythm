# DayRhythm

## Theme & Mobile (OnePlus 12R/OxygenOS 16)
- AMOLED: `#000000` canvas/cards/bars/tasks (`#09090B` max ONLY for elevated modals/sheets; ZERO green/teal tints); Mint `#7FFFD4` accent/1px rim only.
- Sun: `#EEF1F4` canvas, `#FFFFFF` cards, `#0A7A61` accent (`>=4.5:1`).
- RTL Arabic, 12h, 5m grid; `421x926`, 28px edge guard, Predictive Back, safe areas, >=44px targets, no heavy `backdrop-filter`.
- 0 Arabic `letter-spacing`, `<bdi dir="ltr">` Latin/nums, logical CSS, 4px steps, named transitions (no `transition-all`/glow/emoji).
- Portal modals to `document.body`; 200ms post-entrance sweep; `@layer components`: static `overflow-x: clip` (no reflow).

## Engineering & Git
- Files <=240L. Never touch `adhanMinutes`/`prayerDurations`. No local builds (CI). Push `main`; never stage `dev-dist/`.
- React 19 + TypeScript 7 strict (no `any`/blind `as`), `localStorage` writes on user action/accepted sync only, Spirc WS + Firestore, 90% battery alerts, audio sanctuary.

## Workflow & Handoff
- `caveman` English. Verify: targeted `vitest` + `tsc --noEmit`.
- Start: read `.handoff/progress.md` + `.handoff/task_plan.md` (first 50L).
- Stop: update `.handoff/progress.md` (5-line summary) before ending.
