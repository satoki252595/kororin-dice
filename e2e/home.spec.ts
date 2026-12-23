/** What once went wrong around the home, the pause and the first look, so that it cannot come back. */
import { expect, test, type Page } from '@playwright/test';
import game from '../game.config.json' with { type: 'json' };
import { open, setHidden, startGame, watchProblems } from './helpers';

interface State { phase: string; ready: boolean; cmds: number; island: number; bank: number; reached: number; goal: number; lit: number[]; plan: { mode: string; day: string | null }; ui: { shown: number; word: string | null } }
type Dbg = { state(): State; act(c: unknown): boolean; step(n: number): void; freeze(b: boolean): void; jump(n: number, o?: object): void; play(o: object): void; home(): void; edit(o: object): void; start(s: number, n: number): void; save(): { got: string[]; stamps: string[]; dayRun: { day: string } | null }; advise(p: string): unknown; book(): void };
const run = <T, A>(page: Page, f: (d: Dbg, a: A) => T, a: A): Promise<T> => page.evaluate(({ src, a: arg }) => (0, eval)(`(${src})`)(window.__dbg, arg) as T, { src: f.toString(), a }) as Promise<T>;
const state = (page: Page): Promise<State> => run(page, (d) => d.state(), 0);
const played = { runs: 5, done: 4, wins: 2, best: 86_565_770, stake: 2, isles: 14, taken: ['pw1'], seen: ['pw1', 't2'], got: ['hanakazari', 'ribon'], fresh: ['ribon'], lands: { hara: 60000 } };
/** Before the page loads: the save of somebody who has played; written once. */
const saved = (page: Page, data: object): Promise<unknown> => page.addInitScript((d) => {
  if (!sessionStorage.getItem('once')) localStorage.setItem('kororin-save', JSON.stringify({ v: 2, data: d }));
  sessionStorage.setItem('once', '1');
}, data);
const unfinished = { rules: 3, seed: 7, cmds: [], mode: 'free', day: null, leader: 'buu', stake: 1, map: true, force: null, first: false };

for (const size of [{ width: 320, height: 568 }, { width: 375, height: 549 }, { width: 402, height: 714 }, { width: 440, height: 956 }]) {
  for (const run_ of [null, unfinished]) {
    test(`nothing lies over a button of the home at ${size.width}x${size.height}${run_ ? ', with a saved run' : ''}`, async ({ page }, info) => {
      test.skip(!info.project.name.endsWith('375x549'), 'brings its own sizes');
      await page.setViewportSize(size);
      await saved(page, { ...played, run: run_ });
      await open(page);
      await expect(page.locator('.gs-start-gate .k-home')).toBeVisible();
      const r = await page.evaluate(() => {
        const bad: string[] = [], list = [...document.querySelectorAll<HTMLElement>('.k-home button, .gs-hud button')].filter((b) => b.offsetWidth && getComputedStyle(b).visibility !== 'hidden');
        for (const b of list) {
          const q = b.getBoundingClientRect();
          // the corners are round: stay on the button
          for (let i = 1; i < 10; i++) for (let k = 1; k < 6; k++) {
            const x = q.x + (q.width * i) / 10, y = q.y + (q.height * k) / 6, hit = document.elementFromPoint(x, y);
            if (hit !== b && !b.contains(hit) && (i > 2 && i < 8 || k > 1 && k < 5)) bad.push(`${b.textContent || b.dataset.leader}: ${hit?.className}`);
          }
        }
        return { n: list.length, bad, link: document.querySelector('.gs-link')!.getBoundingClientRect().height };
      });
      expect(r.bad).toEqual([]);
      expect(r.n).toBeGreaterThan(run_ ? 4 : 10);
      // nothing runs over the edge of the panel, whatever the flag says
      const wide = await run(page, (d) => {
        const out: number[] = [];
        for (let n = 0; n < 9; n++) {
          d.edit({ stake: 8, flag: n, run: null });
          document.querySelector<HTMLElement>('.k-home .leaders button')?.click();
          const own = document.querySelector('.k-home .own')!.getBoundingClientRect();
          for (const e of document.querySelectorAll('.k-home .own *')) if (e.getBoundingClientRect().width && (e.getBoundingClientRect().right > own.right || e.getBoundingClientRect().left < own.left)) out.push(n);
        }
        return out;
      }, 0);
      expect(run_ ? [] : wide).toEqual([]);
      if (!run_) await run(page, (d) => d.edit({ stake: 2, flag: 0 }), 0);
      expect(r.link).toBeLessThanOrEqual(48);
      expect(r.link).toBeGreaterThanOrEqual(44);
      const b = (await page.locator(run_ ? '[data-play=resume]' : '[data-play=day]').boundingBox())!;
      await page.touchscreen.tap(b.x + b.width * 0.6, b.y + b.height / 2);
      await expect(page.locator('.gs-start-gate')).toHaveCount(0);
      await expect.poll(async () => (await state(page)).ready).toBe(true);
      expect(page.url()).not.toContain('credits');
      expect((await state(page)).plan.mode).toBe(run_ ? 'free' : 'day');
    });
  }
}

for (const size of [{ width: 320, height: 568 }, { width: 375, height: 549 }, { width: 402, height: 714 }]) {
  test(`two record lines cover nobody and nothing at ${size.width}x${size.height}`, async ({ page }, info) => {
    test.skip(!info.project.name.endsWith('375x549'), 'brings its own sizes');
    await page.setViewportSize(size);
    await open(page);
    await startGame(page);
    // the longest names, a new accessory and a stamp; won with flag and leader, then lost with two islands
    for (const lost of [false, true]) {
      const top = await run(page, (d, l) => {
        d.freeze(true);
        d.edit({ done: 12, wins: 3, stake: 8, best: 9e15, gold: 1, got: [], flags: { 1: 5 }, leads: { nyan: 5 } });
        if (l) d.play({ seed: 4, recs: ['okashi', 'hara'] });
        else d.jump(6, { seed: 5, leader: 'nyan', stake: 1 });
        for (let i = 0; i < 6000 && d.state().phase !== 'over'; i++) {
          const s = d.state() as unknown as { phase: string; ready: boolean; rolling: boolean; corePhase: string; board: number[]; lit: number[] };
          if (s.phase === 'miss') d.act({ type: 'again' });
          else if (s.ready && !s.rolling) d.act({ type: 'throw', slot: 1, cell: s.corePhase === 'king' ? 19 : s.board.findIndex((v, k) => v >= 0 && !s.lit.includes(k)) });
          d.step(3);
        }
        d.step(90);
        d.freeze(false);
        return (d.state() as unknown as { king: { top: number; bottom: number } }).king;
      }, lost);
      const recs = page.locator('.k-sheet .recs span');
      await expect(recs).toHaveText(lost ? 'はらっぱじま・おかしじま しんきろく！' : 'はた 1・にゃん リーダー しんきろく！');
      await page.waitForTimeout(700);
      const box = await page.evaluate(() => {
        const r = (q: string): DOMRect => document.querySelector(q)!.getBoundingClientRect(), s = r('.k-sheet');
        const inner = [...document.querySelectorAll<HTMLElement>('.k-sheet .recs span, .k-sheet button, .k-sheet .near')].map((e) => e.getBoundingClientRect());
        return { top: Math.min(s.top, ...[...document.querySelectorAll('.k-newitem')].map((e) => e.getBoundingClientRect().top)), bottom: s.bottom, inside: inner.every((b) => b.left >= s.left && b.right <= s.right && b.top >= s.top && b.bottom <= s.bottom), home: r('.k-homebtn').bottom };
      });
      expect(box.inside).toBe(true);
      expect(box.bottom).toBeLessThanOrEqual(size.height);
      // the face of the King stays free
      expect(top.top).toBeGreaterThan(0);
      expect(top.bottom).toBeLessThanOrEqual(box.top + 2);
    }
  });
}

test('a new flag is chosen for the player, said once, and one tap goes back; every flag has its own best', async ({ page }) => {
  await saved(page, { ...played, flag: 1, stake: 1, best: 9_000_000 }); // a save of version 2
  await open(page);
  const best = page.locator('.k-home .own .best'), line = page.getByText('あたらしい はた 2！');
  await expect(best).toHaveText('はた 1：はじめて！');
  await expect(line).toHaveCount(0);
  await startGame(page);
  await run(page, (d) => {
    d.freeze(true);
    d.jump(6, { seed: 5, stake: 1, map: true });
    d.step(120);
    d.act({ type: 'throw', slot: 1, cell: 19 });
    for (let i = 0; i < 900 && d.state().phase !== 'over'; i++) d.step(5);
    d.freeze(false);
  }, 0);
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'ホーム' }).tap();
  await expect(line).toBeVisible();
  await expect(best).toHaveText('はた 2：はじめて！');
  await page.getByRole('button', { name: 'はたを へらす' }).tap();
  await expect(best).toContainText('はた 1：さいこう');
  await expect(line).toHaveCount(0);
  await page.getByRole('button', { name: 'はたを へらす' }).tap();
  await expect(best).toHaveText('はた なし：さいこう 900まん');
  await page.getByRole('button', { name: 'はたを ふやす' }).tap();
  await page.reload();
  await expect(best).toContainText('はた 1：さいこう');
  await expect(line).toHaveCount(0);
});

test('no picture makes a frame wait for the GPU on the way to the home, into a new run and to the map', async ({ page }) => {
  await saved(page, played);
  await page.addInitScript(() => {
    const w = window as unknown as { waits: number }, p = WebGL2RenderingContext.prototype, old = p.readPixels as (...a: unknown[]) => void;
    w.waits = 0;
    p.readPixels = function (this: WebGL2RenderingContext, ...a: unknown[]) {
      if (typeof a[6] !== 'number') w.waits++; // into memory of the page, not into a buffer of the GPU
      old.apply(this, a);
    } as typeof p.readPixels;
  });
  await open(page);
  await startGame(page);
  await run(page, (d) => {
    d.freeze(true);
    d.jump(6, { seed: 5 });
    d.step(120);
    d.act({ type: 'throw', slot: 1, cell: 19 });
    for (let i = 0; i < 900 && d.state().phase !== 'over'; i++) d.step(5);
    d.freeze(false);
  }, 0);
  await page.waitForTimeout(3000);
  const zero = (): Promise<unknown> => page.evaluate(() => ((window as unknown as { waits: number }).waits = 0));
  const waits = (): Promise<number> => page.evaluate(() => (window as unknown as { waits: number }).waits);
  await zero();
  await page.getByRole('button', { name: 'ホーム' }).tap();
  await expect(page.locator('.k-home .leaders img').first()).toBeVisible();
  await page.locator('[data-play=new]').tap();
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await page.waitForTimeout(4000);
  await run(page, (d) => {
    d.freeze(true);
    for (let i = 0; i < 9000 && (d.state().phase as string) !== 'map'; i++) {
      const s = d.state() as unknown as { phase: string; ready: boolean; rolling: boolean };
      if (s.phase === 'miss') d.act({ type: 'again' });
      else if (s.phase === 'gift') d.act({ type: 'gift', i: 0 });
      else if (s.ready && !s.rolling) d.act(d.advise('plan:match'));
      d.step(5);
    }
    d.freeze(false);
  }, 0);
  await expect(page.locator('.k-isle img.land').first()).toBeVisible();
  expect(await page.locator('.k-isle img.land').first().evaluate((e: HTMLImageElement) => e.src.length)).toBeGreaterThan(2000);
  expect(await waits()).toBe(0);
});

test('coming back to the open picture book or share picture shows the resume screen, and the book is still there', async ({ page }) => {
  await open(page);
  await startGame(page);
  await run(page, (d, p) => { d.edit(p); d.home(); }, played);
  await page.getByRole('button', { name: 'ずかん' }).tap();
  const middle = (): Promise<string> => page.evaluate(() => {
    const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2)!;
    return e.closest('.gs-resume') ? 'resume' : e.closest('.k-book') ? 'book' : e.closest('.k-shot') ? 'shot' : e.className;
  });
  expect(await middle()).toBe('book');
  await setHidden(page, true);
  await setHidden(page, false);
  expect(await middle()).toBe('resume');
  await page.getByText('タップで さいかい').tap();
  expect(await middle()).toBe('book');
  // the share picture, in a browser that cannot share
  await page.evaluate(() => {
    document.querySelector('.k-book')!.remove();
    const s = document.createElement('div');
    s.className = 'k-shot';
    document.querySelector('#gs-root')!.append(s);
  });
  expect(await middle()).toBe('shot');
  await setHidden(page, true);
  await setHidden(page, false);
  expect(await middle()).toBe('resume');
});

test('what was earned is owned before anybody looks: no "あと 0"', async ({ page }) => {
  await saved(page, { ...played, got: [], fresh: [] });
  await open(page);
  await expect(page.locator('.k-bookbtn .k-new')).toBeVisible();
  expect((await run(page, (d) => d.save(), 0)).got).toContain('hanakazari');
  await startGame(page);
  await run(page, (d) => { d.edit({ pops: [502, 0, 0, 0, 0, 0] }); d.home(); }, 0);
  await page.getByRole('button', { name: 'ずかん' }).tap();
  expect((await run(page, (d) => d.save(), 0)).got).toContain('muffler');
  await expect(page.locator('.k-book')).not.toContainText('あと 0');
  for (const cell of await page.locator('.k-book .cell.lock').all()) {
    await cell.dispatchEvent('click');
    await expect(page.locator('.k-book .foot')).not.toContainText('あと 0');
  }
});

test('an island of the day begun before midnight can be finished after it', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 23, 58));
  await saved(page, played);
  await open(page);
  await page.locator('[data-play=day]').tap();
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await run(page, (d) => d.act(d.advise('lit:random')), 0);
  await page.clock.setFixedTime(new Date(2026, 11, 25, 0, 1));
  await page.getByRole('button', { name: 'とめる' }).tap();
  await page.locator('.k-pause').getByRole('button', { name: 'ホーム' }).tap();
  const day = page.locator('.k-home .day');
  await expect(day).toContainText('12がつ 24にち');
  await expect(day).toContainText('つづき');
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  await expect(day).toContainText('12がつ 24にち');
  await page.locator('[data-play=day]').tap();
  await expect.poll(async () => (await state(page)).phase).toMatch(/play|gift/);
  expect(await state(page)).toMatchObject({ cmds: 1, plan: { mode: 'day', day: '2026-12-24' } });
  // to its end
  await run(page, (d) => {
    d.freeze(true);
    for (let i = 0; i < 9000 && d.state().phase !== 'over'; i++) {
      const s = d.state();
      if (s.phase === 'miss') d.act({ type: 'again' });
      else if (s.phase === 'gift' || (s.ready && !(s as unknown as { rolling: boolean }).rolling)) d.act(d.advise('human:match'));
      d.step(5);
    }
    d.freeze(false);
  }, 0);
  expect((await run(page, (d) => d.save(), 0)).stamps).toEqual(['2026-12-24']);
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: 'ホーム' }).tap();
  await expect(day).toContainText('12がつ 25にち');
  await expect(day).toContainText('あそぶ');
});

test('while aiming the big number is the real one; the pill tells what the throw would make of it', async ({ page }) => {
  await open(page);
  await startGame(page);
  const r = await run(page, (d) => {
    d.freeze(true);
    d.start(5, 1);
    d.step(100);
    const text = (q: string): string => document.querySelector(q)!.textContent!, out = [];
    for (let i = 0; i < 6 && d.state().phase === 'play'; i++) {
      const c = d.advise('plan:match') as object, before = text('.k-score');
      d.act({ ...c, type: 'aim' });
      d.step(10);
      const aimed = text('.k-score'), pill = text('.k-sum'), green = document.querySelector('.k-sum')!.classList.contains('win');
      d.act(c);
      let falls = 0, last = d.state().ui.shown;
      const after = d.state().reached, goal = d.state().goal;
      for (let k = 0; k < 900 && d.state().phase === 'play' && (k < 30 || (d.state() as unknown as { rolling: boolean }).rolling); k++) {
        d.step(1);
        if (d.state().ui.shown < last) falls++;
        last = d.state().ui.shown;
      }
      d.step(60);
      out.push({ before, aimed, pill: pill.split('→ ')[1], after: after.toLocaleString('en-US'), green, met: after >= goal, falls });
    }
    return out;
  }, 0);
  expect(r.length).toBeGreaterThan(0);
  for (const t of r) {
    expect(t.aimed).toBe(t.before);
    expect(t.pill).toBe(t.after);
    expect(t.green).toBe(t.met);
    expect(t.falls).toBe(0);
  }
  expect(r.at(-1)!.green).toBe(true);
});

test('the pill stays on one line and on the page with the largest numbers at 320', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await startGame(page);
  await run(page, (d) => { d.freeze(true); d.jump(5, { seed: 5 }); d.step(120); }, 0);
  await page.evaluate(() => {
    const d = window.__dbg as unknown as Dbg & { state(): { board: number[] } };
    // a team nobody will have: numbers of おく
    (d as unknown as { grant(ids: string[]): void }).grant(['pw1', 'pw1', 'p3', 't1', 't2', 'f5', 'f5', 'f3', 'f3', 'p1', 't4', 'pw0', 'pw2', 'pw3', 'pw4', 'pw5']);
    d.step(120);
    d.act({ ...(d.advise('plan:match') as object), type: 'aim' });
    d.step(10);
  });
  const b = (await page.locator('.k-sum').boundingBox())!;
  await expect(page.locator('.k-sum')).toContainText('→');
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(320);
  expect(b.height).toBeLessThan(28);
});

test('the flag says its newest rule once, on the first island', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await startGame(page);
  for (const [stake, words] of [[2, 'はた 2：いわが 1つ'], [8, 'はた 8：なげる かず 5']] as const) {
    const seen = await run(page, (d, n) => {
      const words = { first: [] as string[], later: [] as string[] }, note = (to: string[]): void => {
        const w = d.state().ui.word;
        if (w && to.at(-1) !== w) to.push(w);
        const e = document.querySelector('.k-shout')!.getBoundingClientRect();
        if (w?.startsWith('はた') && (e.x < 0 || e.right > innerWidth)) to.push('off the page');
      };
      d.freeze(true);
      d.play({ stake: n, seed: 5 });
      for (let i = 0; i < 400; i++) { d.step(1); note(words.first); }
      d.jump(2, { stake: n, seed: 5 });
      for (let i = 0; i < 400; i++) { d.step(1); note(words.later); }
      return words;
    }, stake);
    expect(seen.first.filter((w) => w === words)).toHaveLength(1);
    expect(seen.first).not.toContain('off the page');
    expect(seen.later.filter((w) => w.startsWith('はた'))).toEqual([]);
  }
});

test('before the script has come the page says that it is loading', async ({ page }) => {
  const problems = watchProblems(page);
  await page.route('**/assets/*.js', async (r) => {
    await new Promise((ok) => setTimeout(ok, 2500));
    await r.continue();
  });
  await page.goto('./', { waitUntil: 'commit' });
  await page.waitForTimeout(1500);
  await expect(page.getByText('よみこみちゅう…')).toBeVisible();
  await expect(page.locator('#boot b')).toHaveText(game.title);
  await expect(page.locator('.gs-start-gate')).toBeVisible();
  await expect(page.locator('#boot')).toHaveCount(0);
  const url = game.site + game.publicBase;
  expect(await page.locator('meta[property="og:url"]').getAttribute('content')).toBe(url);
  for (const m of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) expect(await page.locator(m).getAttribute('content')).toBe(`${url}social-card.png`);
  expect(problems()).toEqual([]);
});
