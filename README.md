# ころりんダイス (kororin-dice)

A turn-based team builder for phones, on a bright floating 3D island (three.js 0.170.0). This repository holds the foundation
(phone shell, sound pipeline, offline and release tooling, test harness) and a demo scene that
uses all of it. The game itself comes next and replaces `src/demo/` and `src/sim/demo.ts`.

```
nix develop            # Node 22 (or use your own)
npm ci
npm run dev            # http://localhost:5173, add ?dbg=1 for window.__dbg
npm run build && npm run serve     # production build on http://localhost:8080
```

| Command | What it checks or makes |
|---|---|
| `npm run typecheck`, `npm test` | strict TypeScript, unit tests, purity of `src/sim/` |
| `npm run smoke` | production build in WebKit and Chromium at 375x549, 402x714, 440x796 |
| `npm run bots`, `npm run bots:selftest` | bot games against `tools/bots/gates.json` |
| `npm run shots` | labelled screenshots (`tools/scenes.mjs`) into `.scratch/shots/` |
| `npm run frametime` | frame times with a slowed CPU |
| `npm run audio`, `audio:check`, `audio:proof` | render the sound, check the files, measure the mix |
| `npm run icons`, `npm run licenses` | icons and social card, `LICENSES.md` |
| `npm run rehearse` | update, offline, broken release, rollback on one origin |

`src/shell/app.ts` wires everything; a game supplies one `Game` object (see `src/demo/main.ts`).
Browsers for the tests: `npx playwright install chromium webkit`. Rendering sound needs `ffmpeg`.

Nothing is published: the Pages workflow is manual and switched off. Licences: `LICENSES.md`.
