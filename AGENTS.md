# DayRhythm

- Live CSS (`src/index.css`, `src/styles/`) = truth. Sun `#F3F1EC`/`#FAF9F6`/`#F7FAFB`/`#0B6E58`; AMOLED `#000000` + live glass.
- No global Tailwind selectors, unlayered overrides, or weakened visual tests. High risk (<=1/commit): `glass*.css`, tokens, `sheetTokens.ts`, `press.css`, `GlassButton`, `PcModalFrame`.
- RTL Arabic, 12h/5m, 421x926, 28px guard, safe areas, >=44px targets, Predictive Back, digits-only LTR `bdi` (times via `TimeText`/`TimeRange`, ص/م outside), logical CSS, 4px steps. Named transitions; no glow/heavy blur/Arabic tracking.
- Emoji for life concepts (prayer, food, water, sleep, habits), line icons for controls; never both for one item. Settings section headings use the custom DayRhythm SVGs in `src/components/settings/SettingsTopicIcon.tsx` (Wave 6, `270f88e7`). Do NOT replace them with emojis. No `✨` cliché.
- Smooth Appear/Disappear: menus, options, section switches, and warnings transition smoothly with zero abrupt jumps or layout shifts (`prefers-reduced-motion` safe).
- Smart Minimalism: show rich details in the cleanest, compact minimalist layout with unified main-UI typography.
- Portal to body, sheet light sweep 1200ms starting 120ms after open (approved target; slow ambient light unchanged), static `overflow-x: clip` in components layer.
- <=240 lines/file. Protect `adhanMinutes`/`prayerDurations`. React 19/TS 7 strict. Storage on action/sync only. Spirc/Firestore, 90% battery, audio sanctuary.
- No local builds; targeted Vitest + tsc; push `main`; never stage `dev-dist`.
- Caveman English; read first 50 lines of handoff progress/plan; end with 5-line progress update.
- Context7 Up-to-Date Docs Gate: before writing, modifying, or migrating code that relies on external library APIs, hooks, configs, or package upgrades, query Context7 MCP (`resolve-library-id` + `query-docs`) for current official docs, not memory. Skip for trivial CSS/copy/local-only tweaks.
