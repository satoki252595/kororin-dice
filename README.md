# はなころダイス (kororin-dice)

A turn-based team builder for phones on bright floating 3D islands (three.js 0.170.0): drag a die
creature onto the island, its neighbours roll on, families of three pop, flowers multiply the
points. Every animal with two gift cards doubles all points once; the giant King ends every run.

Play: https://satoki252595.github.io/kororin-dice/

| Where | What |
|---|---|
| `src/sim/core.ts` | the rules: pure, seeded, configurable (`DESIGN` = the brief, `CFG` = this game) |
| `src/sim/bots.ts` | players of every kind for balance, tests and `__dbg.bot(name)` |
| `src/game/director.ts` | owns the run, plays the events of the rules as a show |
| `src/game/view.ts`, `gags.ts` | the 3D stage; what the creatures do when a gift works |
| `src/game/ui.ts`, `giftart.ts` | HUD, gift cards with moving pictures, result |
| `src/art/` | cast, islands, flowers, effects: instanced, at most 25 draw calls |
| `src/shell/` | phone shell: loop, sound, save, offline, pause |
| `tests/design/` | the design core of the brief; `tests/parity/` plays 240 runs against it |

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
| `node tools/bots/tune.mjs --set='{"near":6}'` | win rate of the six themes under changed numbers |
| `npm run shots` | labelled screenshots (`tools/scenes.mjs`) into `.scratch/shots/` |
| `npm run frametime -- --screen=king\|gift\|choose` | frame times of one screen (Chromium: with a slowed CPU) |
| `npm run audio`, `audio:check`, `audio:proof` | render the sound, check the files, measure the mix |
| `npm run icons`, `npm run licenses` | icons and social card, `LICENSES.md` |
| `npm run rehearse` | update, offline, broken release, rollback on one origin |

`src/shell/app.ts` wires everything; the game supplies one `Game` object (`src/game/main.ts`).
Debug: `?dbg=1`, then `__dbg.jump(1..6)`, `.bot(name)`, `.grant([ids])`, `.offer([3 ids])`, `.act(cmd)`, `.state()`,
`.lesson(seed)` (the very first run). `?dbg=1&film=0|1|2` chooses where the gift cards draw from: the big
canvas, one bitmap (the game), small canvases; `state().films` and `state().ui.film` tell what happened.
Cards and sheets take no press that began in their first 0.6 s: scripts must wait, `__dbg.act` need not.

What a player can find is data, one row each:

| what | where |
|---|---|
| island twists, leaders, flags | `src/sim/ext-data.ts` (rules in `core.ts`) |
| gifts | `GIFTS` in `src/sim/core.ts` |
| accessories and when they come | `src/art/accessories.ts`, `RULESET` in `src/game/progress.ts` |
| island of the day, save, what opens when | `src/game/progress.ts` (no DOM, no clock: tested with numbers) |

Every twist, leader and flag has rows in `tools/bots/gates.json`; a bot policy takes them after an
"@": `human:think@force=ice`, `plan:think@leader=usa,stake=3,map=star`.
To look at one: `?dbg=1`, then `__dbg.play({ map: true, leader: 'usa', stake: 2 })`,
`__dbg.jump(3, { force: 'cloud' })`, `__dbg.home()`, `__dbg.book('wear')`; `&day=2026-12-24` sets the day.

**After a change of the rules raise `RULES` in `src/sim/core.ts`**: a saved run is replayed from its commands. Where the old rules can still be written as a config, keep them in `OLD_RULES`: a saved run is then finished by the rules it began with.
Browsers for the tests: `npx playwright install chromium webkit`. Rendering sound needs `ffmpeg`.

## Release and rollback

The game is published by hand: `gh workflow run deploy.yml --ref main`. The workflow runs only while the repository
variable `PAGES_ENABLED` is `yes`. Every release has a tag (`v1.0.0`, ...).
To roll back, run the same workflow on the previous release tag: `gh workflow run deploy.yml --ref v1.0.0`.
Phones take over the older build like any update and keep their saves.

Licences: `LICENSES.md`.
