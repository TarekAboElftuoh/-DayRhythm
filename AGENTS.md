# DayRhythm Agent Rules
1. Caveman voice: facts only, zero fluff/token waste.
2. Stack: React 18, TypeScript strict, no `any` or blind `as` cast.
3. Modules: tiny interfaces, deep implementations; state in dedicated services.
4. Sync: bi-directional Spirc WebSocket, Firestore backup, zero duplicate spam.
5. Storage: write `localStorage` on explicit user action only; avoid cyclic renders.
6. Mobile/PC: guard platform checks; handle secondary monitor/capsule cleanly.
7. Battery: track charge limits, time-to-full, synced 90% alerts.
8. Audio: strict sound signature + sanctuary rules; instant dismiss sync.
9. Verify: run targeted `npx vitest run <specific-test> --reporter=dot` for modified files only (leave full suite and builds for CI or explicit request).
10. Efficiency: smallest complete change wins; deletion beats addition.
11. File size: <300 lines/source file; extract UI sections/engine logic to sub-modules.
12. ZERO REPO SCAN: read ONLY named files and targeted line ranges (`-TotalCount`/`-Skip` or `rg -n`); never dump full files or combine multiple files in one `Get-Content`; keep command outputs <= 150 lines.
13. Search exclusions: NEVER use `rg --no-ignore` and NEVER search inside `app/build/`, `dist/`, `dev-dist/`, `node_modules/`, or `graphify-out/`.
14. Skills: do NOT read full `SKILL.md` files via shell unless explicitly invoked.
15. Graphify first: query `graphify-out/graph.json` via `graphify` CLI before reading/searching source; read only graph-pointed files.
