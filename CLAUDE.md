# DayRhythm Strict Rules
- Mode: ponytail (full), caveman, surgical-patch, context-mode, verify-and-stop, caveman-commit.
- ZERO REPO SCAN: Read ONLY explicitly named files. Never scan the whole repo.
- GIT ISOLATION: Never edit main directly; always work on the specified branch.
- VERIFY ONCE: Run `npx tsc --noEmit && npm run build` once (must exit 0), commit, and stop.
- Replies: Max 5 concise bullets.
- GRAPHIFY FIRST: Always query the `graphify` graph (`graphify-out/graph.json`, via `graphify query "..."`, `graphify explain "X"`, `graphify path "A" "B"`) BEFORE reading source files or searching the repo. Read source only for the specific files the graph points to.
