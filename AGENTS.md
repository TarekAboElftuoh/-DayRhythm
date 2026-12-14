# DayRhythm

- Live CSS tokens in `src/index.css` and `src/styles/` are the single source of truth. Sun: `#F3F1EC` canvas, `#FAF9F6`/`#F7FAFB` cards, `#0B6E58` accent. AMOLED: `#000000` canvas, live glass surfaces.
- Never add global selectors matching Tailwind classes or unlayered rules overriding utilities.
- High risk: `glass*.css`, token files, `sheetTokens.ts`, `press.css`, `GlassButton`, `PcModalFrame`. Change at most one per commit.
- Never edit visual/theme tests in the same commit just to force a visual change to pass.
- RTL Arabic, 12h/5m, 421x926, 28px guard, safe areas, 44px targets, Predictive Back. Zero Arabic tracking, LTR `bdi`, logical CSS, 4px steps. Named transitions, no glow/emoji/heavy blur.
- Portal to body, 200ms sweep, static `overflow-x: clip` in components layer.
- <=240 lines/file. Protect `adhanMinutes`/`prayerDurations`. React 19/TS 7 strict. Storage on action/sync only. Spirc/Firestore, 90% battery alerts, audio sanctuary.
- No local builds. Targeted Vitest + tsc. Push main. Never stage dev-dist.
- Caveman English. Read first 50 lines of handoff progress/plan. End with five-line progress update.
