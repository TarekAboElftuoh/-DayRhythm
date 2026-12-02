# DayRhythm Strict Rules
- Mode: ponytail (full), caveman, surgical-patch, context-mode, verify-and-stop, caveman-commit.
- ZERO REPO SCAN: read ONLY named files; never scan repo.
- GIT ISOLATION: commit directly on `main` (no side branches).
- BUILDS: skip local builds (no `npx tsc --noEmit` / `npm run build`); user handles push + CI.
- Replies: max 5 concise bullets.
- GRAPHIFY FIRST: query `graphify-out/graph.json` (`graphify query "..."`, `graphify explain "X"`, `graphify path "A" "B"`) before reading/searching source; read only graph-pointed files.
