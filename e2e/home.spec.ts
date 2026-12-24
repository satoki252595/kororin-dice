/** What once went wrong around the home, the pause and the first look, so that it cannot come back. */
import { expect, type Page } from '@playwright/test';
import game from '../game.config.json' with { type: 'json' };
import { calm, open, setHidden, startGame, test, watchProblems } from './helpers';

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
  await calm(page);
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

/** Counts from now on how often the page waits for pixels of the GPU. */
const countWaits = (page: Page): Promise<unknown> => page.addInitScript(() => {
  const w = window as unknown as { waits: number }, p = WebGL2RenderingContext.prototype, old = p.readPixels as (...a: unknown[]) => void;
  w.waits = 0;
  p.readPixels = function (this: WebGL2RenderingContext, ...a: unknown[]) {
    if (typeof a[6] !== 'number') w.waits++; // into memory of the page, not into a buffer of the GPU
    old.apply(this, a);
  } as typeof p.readPixels;
});
const noWaits = (page: Page): Promise<unknown> => page.evaluate(() => ((window as unknown as { waits: number }).waits = 0));
const waitsOf = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { waits: number }).waits);
test('no picture makes a frame wait for the GPU on the way to the home, into a new run and to the map', async ({ page }) => {
  await saved(page, played);
  await countWaits(page);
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
  await noWaits(page);
  await page.getByRole('button', { name: 'ホーム' }).tap();
  await calm(page);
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
  expect(await waitsOf(page)).toBe(0);
});

test('coming back to the open picture book or share picture shows the resume screen, and the book is still there', async ({ page }) => {
  await open(page);
  await startGame(page);
  await run(page, (d, p) => { d.edit(p); d.home(); }, played);
  await calm(page);
  await page.getByRole('button', { name: 'ずかん' }).tap();
  await calm(page);
  const middle = (): Promise<string> => page.evaluate(() => {
    const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2)!;
    return e.closest('.gs-resume') ? 'resume' : e.closest('.k-book') ? 'book' : e.closest('.k-shot') ? 'shot' : e.className;
  });
  expect(await middle()).toBe('book');
  await setHidden(page, true);
  await setHidden(page, false);
  expect(await middle()).toBe('resume');
  await calm(page);
  await page.getByText('タップで さいかい').tap();
  await calm(page);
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
  await calm(page);
  await page.getByRole('button', { name: 'ずかん' }).tap();
  await calm(page);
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
  await calm(page);
  await page.locator('.k-pause').getByRole('button', { name: 'ホーム' }).tap();
  await calm(page);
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
  await calm(page);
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

for (const wait of [0, 3000]) {
  test(`the picture book opens without waiting for the GPU, ${wait ? "after a while" : "at once"}`, async ({ page }) => {
    await countWaits(page);
    await saved(page, { ...played, wear: ['', '', 'ribon', '', '', ''] });
    await open(page);
    await page.waitForTimeout(wait);
    await noWaits(page);
    const there = async (n: number): Promise<void> => {
      await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.k-book .grid img')].filter((i) => i.src.length > 500).length), { timeout: 2000 }).toBe(n);
      expect(await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.k-book .who img')].filter((i) => i.src.length > 500).length)).toBe(n === 28 ? 6 : 0);
    };
    await page.getByRole('button', { name: 'ずかん' }).tap();
    await expect(page.locator('.k-book .cell')).toHaveCount(28);
    await expect(page.locator('.k-book .who .on img')).toHaveAttribute('alt', 'にゃん');
    await there(28);
    await calm(page);
    const first = await page.locator('.k-book [data-item=ribon] img').getAttribute('src');
    await page.locator('.k-book .who button').nth(4).tap();
    await there(28);
    expect(await page.locator('.k-book [data-item=ribon] img').getAttribute('src')).not.toBe(first);
    // dressed: the face at the top follows
    const face = page.locator('.k-book .who button img').nth(4), bare = await face.getAttribute('src');
    await page.locator('.k-book [data-item=ribon]').tap();
    await expect.poll(() => face.getAttribute('src')).not.toBe(bare);
    await page.locator('.k-book [data-tab=lands]').tap();
    await there(6);
    await page.locator('.k-book [data-tab=cast]').tap();
    expect(await waitsOf(page)).toBe(0);
  });
}

// ---------------------------------------------------------------- double taps

interface At { x: number; y: number }
/**
 * Two taps; `ms` lies between their beginnings. On a busy machine the second one can reach the page
 * much later than it was sent, and then it is no double tap: false, and the caller tries again.
 */
const twice = async (page: Page, at: At, ms: number): Promise<boolean> => {
  await page.evaluate(() => {
    const w = window as unknown as { taps?: { click: number; press: number } };
    if (!w.taps) {
      const s = (w.taps = { click: 0, press: 0 });
      // before the game hears of them: the page itself comes first
      window.addEventListener('pointerdown', () => (s.press = performance.now()), true);
      window.addEventListener('click', () => (s.click ||= performance.now()), true);
    }
    w.taps.click = w.taps.press = 0;
  });
  const t = Date.now();
  await page.touchscreen.tap(at.x, at.y);
  await page.waitForTimeout(Math.max(0, ms - (Date.now() - t)));
  await page.touchscreen.tap(at.x, at.y);
  const apart = await page.evaluate(() => {
    const { click, press } = (window as unknown as { taps: { click: number; press: number } }).taps;
    return press - click;
  });
  if (apart >= 340) test.info().annotations.push({ type: 'late tap', description: `${ms}: ${Math.round(apart)} ms` });
  return apart < 340;
};
/** Until the two taps were as close as they should be; `again` brings the screen back. */
const doubleTap = async (page: Page, at: () => Promise<At>, ms: number, again: () => Promise<unknown>): Promise<void> => {
  for (let i = 0; i < 6; i++) {
    if (await twice(page, await at(), ms)) return;
    await again();
  }
  throw new Error('this machine is too busy for a double tap');
};
const middleOf = async (page: Page, q: string): Promise<At> => {
  const b = (await page.locator(q).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** Play until the phase is reached. */
const reach = async (page: Page, phase: string): Promise<void> => {
  await run(page, (d, to) => {
    d.freeze(true);
    if (to === 'over') {
      d.jump(6, { seed: 5 });
      d.step(120);
      d.act({ type: 'throw', slot: 1, cell: 19 });
    } else d.play({ seed: 4, map: true });
    for (let i = 0; i < 9000 && d.state().phase !== to; i++) {
      const s = d.state() as unknown as { phase: string; ready: boolean; rolling: boolean; board: number[]; lit: number[] };
      if (s.phase === 'gift') d.act({ type: 'gift', i: 0 });
      else if (s.phase === 'play' && s.ready && !s.rolling) d.act(to === 'miss' ? { type: 'throw', slot: 1, cell: s.board.findIndex((v, k) => v >= 0 && !s.lit.includes(k)) } : d.advise('plan:match'));
      d.step(5);
    }
    d.step(60);
    d.freeze(false);
  }, phase);
  expect((await state(page)).phase).toBe(phase);
};

for (const [phase, target] of [['gift', '.k-card'], ['map', '.k-isle'], ['miss', '.k-sheet button'], ['over', '.k-sheet button.pink'], ['over', '.k-homebtn']] as const) {
  test(`a double tap that closes the resume screen presses nothing under it: ${phase} ${target}`, async ({ page }) => {
    await open(page);
    await startGame(page);
    let before!: State;
    const again = async (): Promise<void> => {
      await reach(page, phase);
      await page.waitForTimeout(800);
      before = await state(page);
    };
    // a place on the button that is no button of the pause screen
    const under = async (): Promise<At> => {
      await setHidden(page, true);
      await setHidden(page, false);
      await calm(page);
      const at = await page.evaluate((q) => {
        for (const e of document.querySelectorAll(q)) {
          const b = e.getBoundingClientRect();
          for (let i = 1; i < 10; i++) for (let k = 1; k < 10; k++) {
            const x = b.x + (b.width * i) / 10, y = b.y + (b.height * k) / 10, hits = document.elementsFromPoint(x, y);
            if (hits[0]!.closest('.gs-resume') && !hits[0]!.closest('button') && hits.some((h) => e.contains(h))) return { x, y };
          }
        }
        return null;
      }, target);
      expect(at, 'a place to tap').not.toBeNull();
      return (last = at!);
    };
    let last!: At;
    await again();
    for (const ms of [130, 300]) {
      await doubleTap(page, under, ms, again);
      await expect(page.locator('.gs-resume')).toHaveCount(0);
      expect(await state(page)).toMatchObject({ phase, cmds: before.cmds, island: before.island });
      await expect(page.locator('.k-home')).toHaveCount(0);
      if (ms < 300) continue;
      await page.waitForTimeout(600);
      await page.touchscreen.tap(last.x, last.y);
      await expect.poll(async () => (await state(page)).phase).not.toBe(phase);
    }
  });
}

test('a double tap on ずかん opens the book, on もどる closes it; on ホーム of the result it goes home', async ({ page }) => {
  await saved(page, played);
  await open(page);
  const book = page.locator('.k-book'), gate = page.locator('.gs-start-gate');
  // by the page itself: such a click is never held back
  const press = async (q: string): Promise<void> => {
    await page.evaluate((s) => document.querySelector<HTMLElement>(s)?.click(), q);
    await calm(page);
  };
  const both = async (): Promise<void> => {
    for (const ms of [130, 300]) {
      await doubleTap(page, () => middleOf(page, '.k-bookbtn'), ms, () => press('.k-book .k-round'));
      await expect(book).toHaveCount(1);
      await calm(page);
      await doubleTap(page, () => middleOf(page, '.k-book .k-round'), ms, async () => {
        if (!(await book.count())) await press('.k-bookbtn');
      });
      await expect(book).toHaveCount(0);
      await expect(page.locator('.k-home')).toBeVisible();
      await calm(page);
    }
  };
  await both();
  // the rest of a double tap on a button that would start a run does not reach the gate either
  const play = await middleOf(page, '[data-play=day]');
  await page.locator('.k-bookbtn').tap();
  await calm(page);
  await page.locator('.k-book .k-round').tap();
  await page.touchscreen.tap(play.x, play.y);
  await expect(gate).toHaveCount(1);
  await calm(page);
  await startGame(page);
  for (const ms of [130, 300]) {
    const result = async (): Promise<void> => {
      await press('.k-book .k-round');
      await press('.k-home [data-play=new]');
      await reach(page, 'over');
      await page.waitForTimeout(800);
      await run(page, (d) => d.edit({ fresh: ['ribon'] }), 0);
    };
    await result();
    await doubleTap(page, () => middleOf(page, '.k-homebtn'), ms, result);
    await expect(page.locator('.k-home')).toBeVisible();
    await expect(book).toHaveCount(0);
    await calm(page);
    await expect(page.locator('.k-bookbtn .k-new')).toBeVisible();
  }
  await both();
  await page.locator('[data-play=new]').tap();
  await expect.poll(async () => (await state(page)).ready).toBe(true);
});

for (const how of ['day', 'new']) {
  test(`the first tap of a returning player starts the run and the sound: ${how}`, async ({ page }) => {
    await saved(page, played);
    await open(page);
    await page.locator(`[data-play=${how}]`).tap();
    await expect(page.locator('.gs-start-gate')).toHaveCount(0);
    expect((await state(page)).plan.mode).toBe(how === 'day' ? 'day' : 'free');
    await expect.poll(() => page.evaluate(() => (window.__dbg!.audio() as { state: string }).state)).toBe('running');
  });
}

test('a double tap on はじめから does not throw the run away; an answer after a look does', async ({ page }) => {
  await open(page);
  await startGame(page);
  let before!: State;
  const again = page.locator('.k-pause .row button').last(), resume = page.getByText('タップで さいかい');
  const pause = async (): Promise<void> => {
    if (await resume.count()) await resume.tap();
    await calm(page);
    await run(page, (d) => { d.freeze(true); d.jump(3, { seed: 5 }); d.step(120); d.act(d.advise('lit:random')); d.step(200); d.freeze(false); }, 0);
    before = await state(page);
    expect(before).toMatchObject({ island: 2 });
    await page.getByRole('button', { name: 'とめる' }).tap();
    await calm(page);
    await expect(again).toContainText('はじめから');
  };
  for (const ms of [130, 300]) {
    await pause();
    await doubleTap(page, () => middleOf(page, '.k-pause .row button:last-child'), ms, pause);
    await expect(again).toContainText('ほんとうに？');
    expect(await state(page)).toMatchObject({ island: 2, cmds: before.cmds });
  }
  await page.waitForTimeout(700);
  await again.tap();
  await expect(page.locator('.gs-resume')).toHaveCount(0);
  expect(await state(page)).toMatchObject({ island: 0, cmds: 0 });
});

test('every headline of the result fits its line at 320', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('375x549'), 'brings its own size');
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await startGame(page);
  await reach(page, 'over');
  const wide = await page.evaluate(() => {
    const head = document.querySelector<HTMLElement>('.k-sheet .head')!, out: string[] = [];
    head.querySelector('.stars')!.textContent = '★★★★★';
    for (const gap of ['', '.08em']) for (const words of ['あと ちょっと だったね！', 'はんぶん こえたよ！', 'つぎは もっと いける！', 'おうさまの おまつり！']) {
      head.style.letterSpacing = gap;
      head.firstChild!.textContent = words;
      if (head.scrollWidth > head.clientWidth) out.push(`${words} ${gap}: ${head.scrollWidth} > ${head.clientWidth}`);
    }
    return out;
  });
  expect(wide).toEqual([]);
});
