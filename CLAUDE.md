# DayRhythm Strict Rules
- Mode: ponytail (full), caveman, surgical-patch, context-mode, verify-and-stop, caveman-commit.
- ZERO REPO SCAN: Read ONLY explicitly named files. Never scan the whole repo.
- GIT ISOLATION: Always commit directly on `main` (no side branches).
- BUILDS: Skip local builds (no `npx tsc --noEmit` / `npm run build`); user handles push and CI.
- Replies: Max 5 concise bullets.
- GRAPHIFY FIRST: Always query the `graphify` graph (`graphify-out/graph.json`, via `graphify query "..."`, `graphify explain "X"`, `graphify path "A" "B"`) BEFORE reading source files or searching the repo. Read source only for the specific files the graph points to.
