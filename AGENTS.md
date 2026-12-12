# DayRhythm

## Theme & Mobile (OnePlus 12R/OxygenOS 16)
- AMOLED `#000000` dark / `#eef1f4` sun, `#7FFFD4` accent, `#18181B` surface.
- RTL Arabic, 12h, 5-min grid; `421x926`, 28px edge guard, Predictive Back, safe areas, >=44px targets, no heavy `backdrop-filter`.
- 0 Arabic `letter-spacing`, `<bdi dir="ltr">` for Latin/signed nums, logical CSS, 4px steps, named transitions (no `transition-all`/glow/decorative emoji).
- Modals portal to `document.body`; sweep post-entrance (200ms); `@layer components`: static `overflow-x: clip` (no `overflow`/`position` toggle or `offsetWidth` reflow).

## Engineering & Git
- Files <=240L. Never modify `adhanMinutes` or `prayerDurations`.
- No local Gradle/Vite builds (CI). Push `main`; never stage `dev-dist/`.
- React 18, TS strict (no `any`/blind `as`), tiny types, `localStorage` writes on user actions & accepted sync frames only (never on load), guarded platform checks, Spirc WS + Firestore, 90% battery alerts, audio sanctuary.

## Workflow
- `caveman` English. Targeted reads. Verify: targeted `vitest` + `tsc --noEmit`.

# Compact
- Preserve: modified paths, failing vitest output, invariants.
- Drop: raw file dumps & search listings.
