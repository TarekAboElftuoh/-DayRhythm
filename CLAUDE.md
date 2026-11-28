# DayRhythm Strict Rules
- Mode: ponytail (full), caveman, surgical-patch, context-mode, verify-and-stop, caveman-commit.
- ZERO REPO SCAN: Read ONLY explicitly named files. Never scan the whole repo.
- GIT ISOLATION: Never edit main directly; always work on the specified branch.
- VERIFY ONCE: Run `npx tsc --noEmit && npm run build` once (must exit 0), commit, and stop.
- Replies: Max 5 concise bullets.
