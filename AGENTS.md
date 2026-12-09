# DayRhythm Canonical Rules

## Design & Theme
- Colors: AMOLED `#000000` dark / `#eef1f4` sun, `#7FFFD4` accent, `#18181B` surface.
- Layout: RTL Arabic-first, 12h clock, 5-min grid.

## Mobile Target (OnePlus 12R / OxygenOS 16)
- Viewport: `421x926` logical px, 28px edge gesture guard.
- Navigation & Safe Areas: Predictive Back, Safe Areas, ≥ 44x44px touch targets.
- Performance: No heavy `backdrop-filter`.

## Engineering & Git
- File size: ≤ 250–300 lines per file; extract focused sub-modules instead of bloating existing files.
- Protected invariants: Never modify `adhanMinutes` or `prayerDurations`.
- Git: Commit & push directly to `main`. Never stage `dev-dist/sw.js`.
- Builds: No local Gradle/Vite builds (CI handles builds).
- Architecture: React 18, TypeScript strict, zero `any` or blind `as` casting; tiny interfaces, deep implementations; explicit `localStorage` writes only on user action; guard platform conditionals; live bi-directional Spirc WebSocket + Firestore backup; synchronized 90% battery alerts; strict audio signature/sanctuary adherence.

## Token-Saving Workflow
- Output: `caveman` concise English, facts only, zero fluff.
- Reads: No overlapping reads; read only targeted line ranges or explicitly named files.
- Verification: Targeted `vitest` runs only (plus `npx tsc --noEmit` when needed).

## Arabic RTL & UI Polish Checklist
- Use zero `letter-spacing` on Arabic text.
- Wrap Latin text and signed numbers in Arabic copy with `<bdi dir="ltr">`.
- Use logical CSS properties and start/end alignment.
- Use 4px spacing steps and mobile touch targets of at least 44×44px.
- Name transition properties. Avoid `transition-all`, decorative glow, and decorative emoji.
