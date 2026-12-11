# DayRhythm Rules

## Theme & Mobile (OnePlus 12R / OxygenOS 16)
- AMOLED `#000000` dark / `#eef1f4` sun, `#7FFFD4` accent, `#18181B` surface.
- RTL Arabic-first, 12h clock, 5-min grid; `421x926`, 28px edge guard, Predictive Back, safe areas, >=44x44px targets, no heavy `backdrop-filter`.
- RTL polish: 0 `letter-spacing` on Arabic, `<bdi dir="ltr">` for Latin/signed numbers, logical CSS, 4px steps, named transitions (no `transition-all`, glow, or decorative emoji).
- Modals portal to `document.body`; modal-open sweep fires post-entrance (200ms); `@layer components` hosts: static `overflow-x: clip` (no runtime `overflow`/`position` toggle; no `offsetWidth` reflow).

## Engineering & Git
- Files <=240L; extract sub-modules. Never modify `adhanMinutes` or `prayerDurations`.
- No local Gradle/Vite builds (CI builds). Commit/push directly to `main`; never stage `dev-dist/`.
- React 18, TS strict (no `any`/blind `as`), tiny interfaces, `localStorage` writes on user action only, guarded platform checks, bi-directional Spirc WS + Firestore backup, 90% battery alerts, strict audio sanctuary.

## Workflow
- `caveman` concise English. Targeted line reads. Verify with targeted `vitest` + `npx tsc --noEmit`.

# Compact instructions
- Preserve: modified paths, failing vitest output, invariants.
- Drop: raw file dumps & search listings.
