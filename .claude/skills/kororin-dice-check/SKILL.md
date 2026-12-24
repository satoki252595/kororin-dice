---
name: kororin-dice-check
description: Full check of the kororin-dice repository before a commit or a release (types, unit tests, bots, phone smoke test, sound, screenshots, frame times, release rehearsal). Use when asked to check, verify or release kororin-dice.
---

# Check kororin-dice

Run from the repository root. Prefix long commands with `nice -n 10`; at most 4 processes at once.

1. After every change (seconds): `npm run typecheck && npm test && npm run bots`
2. Before every commit that touches the shell or the game (about a minute): `npm run smoke`
   - one size or test only: `npx playwright test --project=webkit-375x549 -g "whole run"`
     (it tests `dist/`: build first)
3. After a change of the pictures: `npm run build && npm run shots`, then LOOK at
   `.scratch/shots/<engine>/sheet.png`. New scenes go into `tools/scenes.mjs`.
   One picture of the key moments: `node tools/sheet.mjs --to=.scratch/sheet.png`.
   After a change of the numbers in `CFG` (`src/sim/core.ts`): `node tools/bots/tune.mjs`, then
   `npm run bots`. If a run can come out differently, raise `RULES` there: older saved runs are dropped.
4. After a change in `tools/audio/`: `npm run audio` (or `npm run audio -- sfx`), then
   `npm run audio:check && npm run audio:proof`. Commit `public/audio/` and
   `src/audio/manifest.json` together. The numbers do not replace listening.
5. After a change of the drawing: `npm run build && npm run frametime`, before and after, on an
   otherwise idle machine. Headless numbers only compare builds; real phones decide.
6. Before a release: `npm run build && npm run licenses` (commit `LICENSES.md`), then
   `npm run rehearse -- --prev=<build that is live now>`.

Rules that keep it working
- `src/sim/` has no DOM, no clock, no `Math.random`; imports there end in `.ts` (Node runs them).
- Every localStorage key and cache name goes through `ownKey()`.
- A new save format: raise `version` in `createSave` and add a migration; never change an old one.
- Publishing is the owner's decision: start the Pages workflow only for a release that was approved.
