// Release rehearsal: previous build -> next build -> rollback, on one origin, in Chromium and
// WebKit, with a server that behaves like GitHub Pages (max-age=600) and can fail on purpose.
//   npm run rehearse [-- --engine=chromium|webkit --prev=<build folder> --only=text --repeat=N]
// Without --prev both builds come from the working tree and differ only in their build id.
// Before a real release pass the build that is live now as --prev. Exit code 1 on any failure.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { GAME, launch, openPhone, option, ROOT, SIZES, startGame } from '../browser.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.m4a': 'audio/mp4' };
const BASE = GAME.publicBase;
const work = path.join(ROOT, '.scratch/rehearse');
fs.mkdirSync(work, { recursive: true });
const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
const build = (tag) => {
  const dir = path.join(work, tag);
  execFileSync(process.execPath, [vite, 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { cwd: ROOT, env: { ...process.env, GAME_BUILD_TAG: tag }, stdio: ['ignore', 'ignore', 'inherit'] });
  return dir;
};
const A = option('prev') ? path.resolve(option('prev')) : build('previous');
const B = build('next');
const idOf = (dir) => /name="game-build" content="([^"]+)"/.exec(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'))[1];
const audioCount = (dir) => fs.readdirSync(path.join(dir, 'audio')).length;
if (idOf(A) === idOf(B)) throw new Error('both builds have the same id');

/** One server per scenario, so that scenarios can run side by side. */
async function host(dir) {
  const h = { dir, down: false, fail: null, indexFrom: null, audioMs: 0, hits: [] };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (h.down) return req.socket.destroy();
    if (!u.pathname.startsWith(BASE)) return res.writeHead(404).end();
    const rel = decodeURIComponent(u.pathname.slice(BASE.length)) || 'index.html';
    h.hits.push(rel);
    const root = rel === 'index.html' && h.indexFrom ? h.indexFrom : h.dir;
    const file = path.join(root, path.normalize(`/${rel}`));
    const send = () => {
      if (h.fail?.test(rel) || !fs.existsSync(file)) return res.writeHead(404, { 'cache-control': 'max-age=600' }).end('404');
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(fs.readFileSync(file));
    };
    if (h.audioMs && rel.startsWith('audio/')) setTimeout(send, h.audioMs);
    else send();
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  h.url = `http://127.0.0.1:${server.address().port}${BASE}?dbg=1`;
  h.close = () => {
    server.closeAllConnections();
    server.close();
  };
  return h;
}

const until = async (what, fn, ms = 15_000) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) {
      last = e.message; // the page may be in the middle of its reload
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`waited ${ms / 1000} s for: ${what} (last: ${JSON.stringify(last)})`);
};
const must = (ok, what) => {
  if (!ok) throw new Error(what);
};
const buildOf = (page) => page.evaluate(() => document.querySelector('meta[name=game-build]').content);
const tick = (page) => page.evaluate(() => window.__dbg.shell().tick);
const look = (page) =>
  page.evaluate(async (prefix) => {
    const names = await caches.keys();
    const reg = await navigator.serviceWorker.getRegistration();
    return {
      caches: names,
      own: names.filter((n) => n.startsWith(prefix)),
      audio: names.includes(`${prefix}audio`) ? (await (await caches.open(`${prefix}audio`)).keys()).length : 0,
      controlled: !!navigator.serviceWorker.controller,
      waiting: !!reg?.waiting,
      active: reg?.active?.state ?? null,
    };
  }, GAME.prefix);
const shellFiles = (page, dir) => page.evaluate(async (n) => ((await caches.has(n)) ? (await (await caches.open(n)).keys()).length : 0), `${GAME.prefix}shell-${idOf(dir)}`);
const update = (page) => page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration()).update().catch(() => undefined)));
const visit = async (page, h) => {
  await page.goto(h.url);
  await page.waitForFunction(() => window.__dbg);
};
const installed = (page, dir) => until('the worker is in charge and all audio is stored', async () => {
  const s = await look(page);
  return s.controlled && s.audio === audioCount(dir) && s.own.length === 2;
});
/**
 * The update has to reach the title. Chromium now and then keeps the new worker waiting although
 * the old one has nothing left to do (seen with several tabs under load, never in WebKit). The
 * old build is complete and plays on; the next visit after closing the tabs has the new one. That
 * is accepted, and printed. Returns the page that shows the next build.
 */
async function arrives(ctx, page, h, dir, notes) {
  const there = async () => (await buildOf(page)) === idOf(dir);
  if (await until('', there, 6000).catch(() => false)) return page;
  must((await buildOf(page)) === idOf(dir === B ? A : B), 'while the browser holds the update back, the old build stays');
  notes.push('held back by the browser, there on the next visit');
  const next = await ctx.newPage();
  for (const q of ctx.pages()) if (q !== next) await q.close();
  await next.waitForTimeout(500);
  await visit(next, h);
  await until('the next build on the next visit', async () => (await buildOf(next)) === idOf(dir), 6000);
  return next;
}
const save = (page) => page.evaluate((p) => JSON.parse(localStorage.getItem(`${p}save`)), GAME.prefix);
const dataOf = (s) => JSON.stringify(s.data ?? s);

const scenarios = {
  async 'installs, then plays offline with sound'({ page, h }) {
    await visit(page, h);
    await installed(page, A);
    h.down = true;
    await page.reload();
    await page.waitForFunction(() => window.__dbg);
    await startGame(page);
    const files = audioCount(A);
    await until('every audio file decoded offline', () => page.evaluate((n) => window.__dbg.audio().loaded.length === n, files));
    await page.goto(h.url.replace('?dbg=1', 'credits.html'));
    must((await page.title()).length > 0, 'the credits page opens offline');
  },
  async 'an update waits during play and is applied on the title'({ page, h, ctx, notes }) {
    await visit(page, h);
    await installed(page, A);
    await page.evaluate(async () => {
      await (await caches.open('other-game-shell')).put('/other', new Response('x'));
      localStorage.setItem('other-game-save', 'x');
    });
    await startGame(page);
    const before = dataOf(await save(page));
    h.dir = B;
    await update(page);
    await until('the new worker waits', async () => (await look(page)).waiting);
    const t = await tick(page);
    await page.waitForTimeout(1200);
    must((await buildOf(page)) === idOf(A), 'the page was not reloaded during play');
    must((await tick(page)) > t + 20, 'the game went on during the update');
    await page.reload();
    page = await arrives(ctx, page, h, B, notes);
    await installed(page, B);
    const s = await look(page);
    must(s.own.includes(`${GAME.prefix}shell-${idOf(B)}`), 'only the shell of the next build is left');
    must(s.caches.includes('other-game-shell'), "another game's cache is untouched");
    must((await page.evaluate(() => localStorage.getItem('other-game-save'))) === 'x', "another game's save is untouched");
    must(dataOf(await save(page)) === before, 'the save survived the update');
    h.down = true;
    await page.reload();
    must((await buildOf(page)) === idOf(B), 'the next build plays offline');
  },
  async 'two tabs: letting the update in from one does not disturb play in the other'({ page, h, ctx, notes }) {
    await visit(page, h);
    await installed(page, A);
    await startGame(page);
    h.dir = B;
    const second = await ctx.newPage();
    await visit(second, h);
    await update(second).catch(() => undefined);
    await until('the update is let in', () => second.evaluate((b) => document.querySelector('meta[name=game-build]').content === b || window.__dbg.updates().applied, idOf(B)));
    await page.waitForTimeout(500);
    const t = await tick(page);
    await until('the first tab plays on', async () => (await tick(page)) > t + 20);
    must((await buildOf(page)) === idOf(A), 'the first tab was not reloaded');
    await arrives(ctx, second, h, B, notes);
  },
  async 'a release with a missing file is not installed'({ page, h, ctx, notes }) {
    await visit(page, h);
    await installed(page, A);
    h.dir = B;
    h.fail = /^assets\/.*\.js$/;
    await update(page);
    await page.waitForTimeout(800);
    const s = await look(page);
    must(!s.waiting && s.own.includes(`${GAME.prefix}shell-${idOf(A)}`) && s.own.length === 2, 'the old build stays, nothing half-installed is left');
    h.down = true;
    await page.reload();
    await page.waitForFunction(() => window.__dbg);
    must((await buildOf(page)) === idOf(A), 'the old build still plays offline');
    h.down = false;
    h.fail = null;
    await page.reload();
    await arrives(ctx, page, h, B, notes);
  },
  async 'a new worker with the old index.html is not installed'({ page, h, ctx, notes }) {
    await visit(page, h);
    await installed(page, A);
    h.dir = B;
    h.indexFrom = A;
    await update(page);
    await page.waitForTimeout(800);
    must(!(await look(page)).waiting, 'refused while the host still spreads the release');
    h.indexFrom = null;
    await page.reload();
    await arrives(ctx, page, h, B, notes);
  },
  async 'a failed first install leaves a page that works online'({ page, h }) {
    h.fail = /^icons\/icon-512/;
    await visit(page, h);
    await page.waitForTimeout(800);
    const s = await look(page);
    must(!s.controlled && s.own.length === 0, 'no worker and no cache left behind');
    await startGame(page);
    h.fail = null;
    await visit(page, h);
    await installed(page, A);
  },
  async 'slow audio delays neither the start nor the install'({ page, h }) {
    h.audioMs = 2500;
    const t0 = Date.now();
    await visit(page, h);
    await startGame(page);
    must(Date.now() - t0 < 2500, 'the game started before any audio file had arrived');
    await until('the worker is in charge', async () => (await look(page)).controlled);
    h.audioMs = 0;
    await visit(page, h);
    await installed(page, A);
  },
  async 'a shell that another game of the origin threw away comes back online'({ page, h }) {
    h.dir = B; // the build that can do it
    await visit(page, h);
    await installed(page, B);
    // as /suika-game/ does when it starts: everything that is not its own goes
    await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
    // while the host fails nothing half-done may stay
    h.fail = /^icons\/icon-512/;
    await visit(page, h);
    await page.waitForTimeout(700);
    must((await shellFiles(page, B)) === 0, 'all of it or nothing');
    h.fail = null;
    await visit(page, h);
    const all = await until('the shell is back', async () => (await shellFiles(page, B)) > 5 && (await shellFiles(page, B)));
    // one file is missing, and the host is down: what is there stays
    await page.evaluate(async (n) => { const c = await caches.open(n); await c.delete((await c.keys()).find((r) => r.url.includes('icon-192'))); }, `${GAME.prefix}shell-${idOf(B)}`);
    h.fail = /icon-192/;
    await visit(page, h);
    await page.waitForTimeout(700);
    must((await shellFiles(page, B)) === all - 1, 'a failed refill deletes nothing');
    h.fail = null;
    await visit(page, h);
    await until('complete again', async () => (await shellFiles(page, B)) === all);
    h.down = true;
    await page.reload();
    await page.waitForFunction(() => window.__dbg);
    must((await buildOf(page)) === idOf(B), 'and it plays offline');
    await startGame(page);
  },
  async 'rolling back works and keeps the save'({ page, h, ctx, notes }) {
    h.dir = B;
    await visit(page, h);
    await installed(page, B);
    await startGame(page);
    const before = dataOf(await save(page));
    h.dir = A;
    await visit(page, h);
    page = await arrives(ctx, page, h, A, notes);
    await installed(page, A);
    must(dataOf(await save(page)) === before, 'the save survived the rollback');
    h.down = true;
    await page.reload();
    must((await buildOf(page)) === idOf(A), 'and it plays offline');
  },
};

const only = option('only');
const engines = option('engine') ? [option('engine')] : ['chromium', 'webkit'];
console.log(`previous ${idOf(A)}, next ${idOf(B)}`);
let bad = 0;
await Promise.all(
  engines.map(async (engine) => {
    const browser = await launch(engine);
    const list = Array.from({ length: Number(option('repeat', 1)) }, () => Object.entries(scenarios).filter(([n]) => !only || n.includes(only))).flat();
    // two at a time per engine
    await Promise.all([0, 1].map(async () => {
      for (let job; (job = list.shift()); ) {
        const [name, run] = job;
        const h = await host(A);
        const ctx = await openPhone(browser, SIZES[0]);
        const page = await ctx.newPage();
        const errors = [];
        const notes = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const t0 = Date.now();
        try {
          await run({ page, h, ctx, notes });
          must(!errors.length, `page errors: ${errors.join('; ')}`);
          console.log(`ok   ${engine}: ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)${notes.length ? `  NOTE: ${notes.join('; ')}` : ''}`);
        } catch (e) {
          bad++;
          console.log(`FAIL ${engine}: ${name}: ${e.message}`);
        }
        await ctx.close();
        h.close();
      }
    }));
    await browser.close();
  }),
);
console.log(bad ? `${bad} FAILED` : 'release rehearsal passed');
process.exitCode = bad ? 1 : 0;
