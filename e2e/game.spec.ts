/** The game on the production build, played with real pointer input at the three phone sizes. */
import { expect, type Page } from '@playwright/test';
import { calm, open, START, startGame, test, watchProblems } from './helpers';

interface State {
  phase: string; corePhase: string; ready: boolean; rolling: boolean; island: number; hearts: number; seed: number; board: number[]; hand: number[]; petals: number[]; bank: number; reached: number; goal: number;
  lit: number[]; strong: number[]; shown: number[]; order: string[]; offer: string[]; score: number; over: boolean; win: boolean; best: number; cmds: number; aim: { slot: number; cell: number } | null; throwsLeft: number;
  ui: { shown: number; real: number; guess: number | null; word: string | null };
}
type Point = { x: number; y: number };
type Dbg = { state(): State; act(c: unknown): boolean; step(n: number): void; freeze(b: boolean): void; start(s: number, n: number): void; speed(n: number): void; cellAt(i: number): Point; handAt(s: number): Point; advise(name: string): { type: string; slot: number; cell: number; i: number } | null; grant(ids: string[]): void; jump(n: number): void; lesson(s: number): void };
const run = <T, A>(page: Page, f: (d: Dbg, a: A) => T, a: A): Promise<T> => page.evaluate(({ src, a: arg }) => (0, eval)(`(${src})`)(window.__dbg, arg) as T, { src: f.toString(), a }) as Promise<T>;
const state = (page: Page): Promise<State> => run(page, (d) => d.state(), 0);

/** A screen that has just opened takes no press for 0.6 s. */
const ARMED = 700;
const frames = (page: Page): Promise<unknown> => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** Drag a die from the tray to a cell: it floats 56 px above the finger. */
async function flick(page: Page, slot: number, cell: number): Promise<State & { pill: string }> {
  const [h, c] = await run(page, (d, [s, i]) => [d.handAt(s!), d.cellAt(i!)] as const, [slot, cell]);
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  await page.mouse.move(c.x, Math.min(c.y + 56, h.y - 20), { steps: 5 });
  await frames(page); // the preview is drawn with the next frame
  const aimed = await state(page), pill = await page.locator('.k-sum').textContent();
  await page.mouse.up();
  return { ...aimed, pill: pill!.split('→ ')[1] ?? '' };
}

test('a first visit: the thumb shows how, a flick throws, and the result is what the preview said', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page);
  await startGame(page);
  await expect.poll(async () => (await state(page)).lit.length).toBeGreaterThan(0);
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await page.waitForTimeout(700); // the camera has arrived
  const before = await state(page), cell = before.lit.find((c) => c > 8 && c < 28) ?? before.lit[0]!;
  const aimed = await flick(page, 1, cell);
  expect(aimed.aim).toEqual({ slot: 1, cell });
  expect(aimed.ui.guess).toBeGreaterThan(0);
  const after = await state(page);
  expect(after.cmds).toBe(1);
  expect(after.reached).toBe(aimed.ui.guess);
  expect(aimed.pill).toBe(after.reached.toLocaleString('en-US'));
  // the picture catches up with the rules
  await expect.poll(async () => { const s = await state(page); return s.phase === 'play' && !s.rolling ? JSON.stringify(s.shown) === JSON.stringify(s.board) : s.phase === 'gift'; }, { timeout: 12_000 }).toBe(true);
  expect(problems()).toEqual([]);
});

test('dragging back to the tray cancels; a cell in the last row can be touched directly', async ({ page }) => {
  await open(page);
  await startGame(page);
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await page.waitForTimeout(900);
  const [h, mid] = await run(page, (d) => [d.handAt(1), d.cellAt(19)] as const, 0);
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  await page.mouse.move(h.x, h.y - 60, { steps: 4 });
  await page.mouse.move(h.x, h.y - 4, { steps: 4 });
  await page.mouse.up();
  expect((await state(page)).cmds).toBe(0);
  for (const cell of [33, 34, 36, 37, 38]) {
    const c = await run(page, (d, i) => d.cellAt(i), cell);
    await page.mouse.move(mid.x, mid.y);
    await page.mouse.down();
    await page.mouse.move(c.x, c.y, { steps: 6 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect((await state(page)).aim?.cell, `cell ${cell}`).toBe(cell);
    await page.mouse.move(h.x, h.y, { steps: 3 });
    await page.mouse.up();
  }
  expect((await state(page)).cmds).toBe(0);
});

test('a whole run with real pointer input, from the title to the King and into the next run', async ({ page }) => {
  test.setTimeout(320_000); // about 40 s; a WebKit that gets four frames a second needs far longer
  const problems = watchProblems(page);
  await open(page);
  await startGame(page);
  await run(page, (d) => d.speed(3), 0);
  let gifts = 0, throws = 0, king = false;
  const end = Date.now() + 290_000;
  for (let s = await state(page); s.phase !== 'over' && Date.now() < end; s = await state(page)) {
    if (s.phase === 'miss') {
      await page.waitForTimeout(ARMED);
      await page.getByRole('button', { name: 'もういちど' }).tap();
    } else if (s.phase === 'gift') {
      await page.waitForTimeout(ARMED);
      const c = (await run(page, (d) => d.advise('human:match'), 0))!;
      await page.locator('.k-card').nth(c.i).tap();
      gifts++;
      await expect.poll(async () => (await state(page)).phase).not.toBe('gift');
    } else if (s.ready && !s.rolling) {
      king = s.corePhase === 'king';
      const c = (await run(page, (d) => d.advise('plan:match'), 0))!;
      await flick(page, king ? 1 : c.slot, c.cell);
      throws++;
    }
    await page.waitForTimeout(60);
  }
  const s = await state(page);
  expect(s).toMatchObject({ phase: 'over', over: true });
  expect(king).toBe(true);
  expect(gifts).toBeGreaterThanOrEqual(3);
  expect(throws).toBeGreaterThan(8);
  expect(s.best).toBe(s.score);
  // one tap, and the next run is ready to be played within a second and a half
  await run(page, (d) => d.speed(1), 0);
  await page.waitForTimeout(ARMED);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'もういちど' }).tap();
  await expect.poll(async () => { const n = await state(page); return n.ready && n.cmds === 0; }, { intervals: [20] }).toBe(true);
  expect(Date.now() - t0).toBeLessThan(1500);
  expect(problems()).toEqual([]);
});

test('a lost island can be replayed once; then the King comes anyway and the result says how far it was', async ({ page }) => {
  await open(page);
  await startGame(page);
  await run(page, (d) => d.freeze(true), 0);
  // throw where nothing pops until something ends
  const lose = (): Promise<string> => run(page, (d) => {
    for (let i = 0; i < 4000; i++) {
      const s = d.state();
      if (s.phase === 'miss' || (s.corePhase === 'king' && s.ready)) return s.phase;
      if (s.ready && !s.rolling) d.act({ type: 'throw', slot: 1, cell: s.board.findIndex((v, k) => v >= 0 && !s.lit.includes(k)) });
      d.step(5);
    }
    return 'stuck';
  }, 0);
  await run(page, (d) => d.start(4, 1), 0);
  expect(await lose()).toBe('miss');
  await expect(page.getByText('まで あと')).toBeVisible();
  await page.getByRole('button', { name: 'もういちど' }).tap(); // still hurrying: it does not count
  expect((await state(page)).phase).toBe('miss');
  await page.waitForTimeout(ARMED);
  await page.getByRole('button', { name: 'もういちど' }).tap();
  expect(await state(page)).toMatchObject({ phase: 'play', island: 0, hearts: 0, bank: 0 });
  expect(await lose()).toBe('play');
  await run(page, (d) => {
    d.act({ type: 'throw', slot: 1, cell: 19 });
    for (let i = 0; i < 400 && d.state().phase !== 'over'; i++) d.step(5);
  }, 0);
  const s = await state(page);
  expect(s).toMatchObject({ phase: 'over', win: false });
  expect(s.score).toBeGreaterThan(0);
  await expect(page.getByText('しま 1 の めあてまで あと')).toBeVisible();
  await page.getByRole('button', { name: 'もういちど' }).tap();
  expect((await state(page)).phase).toBe('over');
});

test('an interrupted run goes on where it was; はじめから starts afresh', async ({ page }) => {
  await open(page);
  await startGame(page);
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await run(page, (d) => d.act({ type: 'throw', ...{ slot: 1, cell: d.state().lit[0] ?? 3 } }), 0);
  const a = await state(page);
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  await expect(page.getByText('つづきから はじめる')).toBeVisible();
  await startGame(page);
  const b = await state(page);
  expect({ board: b.board, hand: b.hand, bank: b.bank, seed: b.seed }).toEqual({ board: a.board, hand: a.hand, bank: a.bank, seed: a.seed });
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  await page.getByRole('button', { name: 'はじめから' }).tap();
  await expect(page.locator('.gs-start-gate')).toHaveCount(0);
  expect((await state(page)).cmds).toBe(0);
  await page.reload();
  await expect(page.getByText(START)).toBeVisible();
});

test('taps that hurry a bloom choose no gift; a tap after a look does', async ({ page }) => {
  await open(page);
  await startGame(page);
  await run(page, (d) => { d.start(5, 1); d.grant(['pw1', 'p1', 'f5', 'mo1']); }, 0);
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await run(page, (d) => d.act(d.advise('plan:match')), 0);
  const vp = page.viewportSize()!, at = { x: vp.width * 0.7, y: vp.height * 0.6 };
  await expect.poll(async () => (await state(page)).phase, { intervals: [30] }).toBe('show');
  for (let i = 0; i < 60 && (await state(page)).phase === 'show'; i++) {
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(100);
  }
  for (let i = 0; i < 3; i++) await page.touchscreen.tap(at.x, at.y);
  const s = await state(page);
  expect(s).toMatchObject({ phase: 'gift', cmds: 1 });
  await page.waitForTimeout(ARMED);
  await page.touchscreen.tap(at.x, at.y);
  expect((await state(page)).cmds).toBe(2);
});

test('the big number never falls while it is explained, and the finale takes its time and ends on the number of the card', async ({ page }) => {
  await open(page);
  await startGame(page);
  const r = await run(page, (d) => {
    d.freeze(true);
    d.start(5, 1);
    d.grant(['pw1', 'p1', 'f5', 'mo1']);
    d.step(100);
    const watch = (until: string): { ticks: number; falls: number; last: number; score: number } => {
      let ticks = 0, falls = 0, last = 0;
      for (; ticks < 1500 && d.state().phase !== until; ticks++) {
        const n = d.state().ui.shown;
        if (n < last) falls++;
        last = n;
        d.act({ type: 'hurry' });
        d.step(1);
      }
      return { ticks, falls, last, score: d.state().score };
    };
    d.act(d.advise('plan:match'));
    const bloom = watch('gift');
    d.jump(6);
    d.step(120);
    d.act({ type: 'throw', slot: 1, cell: 19 });
    return { bloom, king: watch('over') };
  }, 0);
  expect(r.bloom.falls).toBe(0);
  expect(r.bloom.last).toBeGreaterThan(20000);
  expect(r.king.falls).toBe(0);
  expect(r.king.last).toBe(r.king.score);
  expect(r.king.ticks / 60).toBeGreaterThanOrEqual(6);
});

test('three sizes of ending: a lost run says goodbye in about 4 s, a new best gets one more salvo', async ({ page }) => {
  await open(page);
  await startGame(page);
  const end = (best: number, lost: boolean): Promise<{ s: number; words: string[]; falls: number; last: number; score: number }> => run(page, (d, o) => {
    d.freeze(true);
    (d as unknown as { edit(x: object): void }).edit({ best: o.best });
    if (o.lost) {
      d.start(4, 1);
      for (let i = 0; i < 4000 && !(d.state().corePhase === 'king' && d.state().ready); i++) {
        const s = d.state();
        if (s.phase === 'miss') d.act({ type: 'again' });
        else if (s.ready && !s.rolling) d.act({ type: 'throw', slot: 1, cell: s.board.findIndex((v, k) => v >= 0 && !s.lit.includes(k)) });
        d.step(5);
      }
    } else d.jump(6);
    d.step(150);
    d.act({ type: 'throw', slot: 1, cell: 19 });
    const words = new Set<string>();
    let ticks = 0, falls = 0, last = 0;
    for (; ticks < 1500 && d.state().phase !== 'over'; ticks++) {
      const { ui } = d.state();
      if (ui.shown < last) falls++;
      last = ui.shown;
      if (ui.word) words.add(ui.word);
      d.step(1);
    }
    return { s: ticks / 60, words: [...words], falls, last, score: d.state().score };
  }, { best, lost });
  const lost = await end(9e15, true), lostTop = await end(0, true), won = await end(9e15, false), wonTop = await end(0, false);
  for (const r of [lost, lostTop, won, wonTop]) expect(r).toMatchObject({ falls: 0, last: r.score });
  const said = (r: { words: string[] }, w: string): boolean => r.words.some((x) => x.includes(w));
  expect(lost.s).toBeGreaterThan(3);
  expect(lost.s).toBeLessThanOrEqual(4.6);
  expect([said(lost, 'がんばったね'), said(lost, 'あつまれ'), said(lost, 'おうかん'), said(lost, 'しんきろく')]).toEqual([true, false, false, false]);
  expect([said(lostTop, 'しんきろく'), said(wonTop, 'しんきろく'), said(won, 'しんきろく'), said(won, 'あつまれ')]).toEqual([true, true, false, true]);
  expect(won.s).toBeGreaterThanOrEqual(6);
  for (const more of [lostTop.s - lost.s, wonTop.s - won.s]) {
    expect(more).toBeGreaterThan(1);
    expect(more).toBeLessThan(1.7);
  }
});

test('the last throw of an island is announced, counts five times, and the forecast says so', async ({ page }) => {
  await open(page);
  await startGame(page);
  const r = await run(page, (d) => {
    d.freeze(true);
    d.start(4, 1);
    const words = new Set<string>(), left = (): string => document.querySelector('.k-left')!.textContent!;
    for (let i = 0; i < 3000 && !(d.state().throwsLeft === 1 && d.state().ready && !d.state().rolling); i++) {
      const s = d.state();
      if (s.ready && !s.rolling) d.act({ type: 'throw', slot: 1, cell: s.board.findIndex((v, k) => v >= 0 && !s.lit.includes(k)) });
      d.step(3);
    }
    for (let i = 0; i < 60; i++) {
      if (d.state().ui.word) words.add(d.state().ui.word!);
      d.step(2);
    }
    const sign = left(), a = d.advise('plan:match')!;
    d.act({ type: 'aim', slot: a.slot, cell: a.cell });
    d.step(3);
    const guess = d.state().ui.guess;
    d.act(a);
    const s = d.state();
    for (let i = 0; i < 400; i++) {
      if (d.state().ui.word) words.add(d.state().ui.word!);
      d.step(1);
    }
    return { words: [...words], sign, guess, reached: s.reached };
  }, 0);
  expect(r.words).toContain('さいごの なげ！ てん 5ばい');
  expect(r.words).toContain('てん 5ばい！');
  expect(r.sign).toContain('てん×5');
  expect(r.guess).toBeGreaterThan(0);
  expect(r.reached).toBe(r.guess);
});

test('closing the page in the middle of the finale keeps the score', async ({ page }) => {
  await open(page);
  await startGame(page);
  const score = await run(page, (d) => {
    d.freeze(true);
    d.jump(6);
    d.step(120);
    d.act({ type: 'throw', slot: 1, cell: 19 });
    d.step(120);
    return d.state().score;
  }, 0);
  expect(score).toBeGreaterThan(0);
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  await expect(page.locator('.k-home')).toBeVisible();
  expect((await state(page)).best).toBe(score);
  const wins = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.endsWith('save')).map(([, v]) => (JSON.parse(v) as { data: { wins: number } }).data.wins));
  expect(wins).toEqual([1]);
});

test('a dragged die is where the finger points', async ({ page }) => {
  await open(page);
  await startGame(page);
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await page.waitForTimeout(900);
  const { h, cells } = await run(page, (d) => ({ h: d.handAt(1), cells: d.state().board.map((v, i) => ({ i, v, ...d.cellAt(i) })).filter((c) => c.v >= 0) }), 0);
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  for (const c of cells) {
    // not exactly on it, and as low as a finger from the middle of the tray can go
    const x = c.x + ((c.i % 5) - 2) * 6, y = Math.min(c.y + 56 + ((c.i % 3) - 1) * 8, h.y - 20);
    await page.mouse.move(x, y);
    await frames(page);
    const a = (await state(page)).aim!.cell, p = cells.find((k) => k.i === a)!;
    expect(Math.hypot(p.x - x, p.y - (y - 56)), `cell ${c.i}`).toBeLessThanOrEqual(45);
    if (c.i > 32) expect(a, 'last row').toBe(c.i);
  }
  await page.mouse.move(h.x, h.y);
  await page.mouse.up();
  expect((await state(page)).cmds).toBe(0);
});

test('the words on the buttons of the pause screen can be tapped', async ({ page }) => {
  await open(page);
  await startGame(page);
  await page.locator('.gs-hud .gs-btn').nth(1).tap();
  await expect(page.getByText('あそびかた')).toBeVisible();
  await calm(page);
  for (let i = 0; i < 3; i++) {
    const b = (await page.locator('.k-pause button b').nth(i).boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.locator('.gs-resume')).toHaveCount(1);
  }
  await expect(page.locator('.k-pause button[aria-pressed=false]')).toHaveCount(2);
  await expect(page.getByText('ほんとうに？')).toBeVisible();
});

test('the first run explains the one rule; long chains are ringed', async ({ page }) => {
  await open(page);
  await startGame(page);
  await run(page, (d) => { d.freeze(true); d.lesson(5); d.step(110); }, 0);
  await expect(page.getByText('なげると まわりが つぎの こに かわる')).toBeVisible();
  await expect(page.locator('.k-orderbar .k-order img')).toHaveCount(6); // from the start of the island
  const s = await state(page);
  expect(s.strong.length).toBeGreaterThan(0);
  expect(s.strong.length).toBeLessThan(s.lit.length);
  const words = await run(page, (d) => {
    const seen = new Set<string>(), s = d.state();
    // a quiet throw: a big one would clear the low first goal at once
    d.act({ type: 'throw', slot: 1, cell: s.lit.find((c) => !s.strong.includes(c)) });
    for (let i = 0; i < 400; i++) {
      d.step(1);
      seen.add(d.state().ui.word ?? '');
    }
    return [...seen].join('|');
  }, 0);
  expect(words).toMatch(/ひき そろった！/);
  await expect(page.locator('.k-orderbar .k-order img')).toHaveCount(6);
});

test('a damaged or outdated run never stops the title', async ({ page }) => {
  await open(page);
  const key = await page.evaluate(() => {
    window.__dbg!.act({});
    return Object.keys(localStorage).find((k) => k.endsWith('save')) ?? 'kororin-dice:save';
  });
  await startGame(page);
  const real = await page.evaluate(() => Object.keys(localStorage).find((k) => k.endsWith('save'))!);
  expect(real ?? key).toBeTruthy();
  for (const bad of [{ seed: 5, cmds: [] }, { rules: 1, seed: 5, cmds: [{ type: 'throw', slot: 1, cell: 3 }] }, { rules: 2, seed: 5, cmds: null }, { rules: 2, seed: 5, cmds: [null, 7] }, 'x']) {
    // written by a page that does not save on leaving
    await page.addInitScript(([k, r]) => {
      if (!sessionStorage.getItem(JSON.stringify(r))) localStorage.setItem(k as string, JSON.stringify({ v: 1, data: { runs: 3, seen: 'oops', run: r } }));
      sessionStorage.setItem(JSON.stringify(r), '1');
    }, [real, bad] as const);
    await page.reload();
    await page.waitForFunction(() => window.__dbg);
    // every word is written down: one that stands for a second can be missed by asking now and then
    await page.evaluate(() => {
      const w = window as unknown as { words: string[] };
      w.words = [];
      const look = (): void => {
        const { word } = (window.__dbg!.state() as { ui: { word: string | null } }).ui;
        if (word) w.words.push(word);
        requestAnimationFrame(look);
      };
      look();
    });
    await startGame(page);
    await expect.poll(async () => (await state(page)).ready, JSON.stringify(bad)).toBe(true);
    expect((await state(page)).cmds).toBe(0);
    await expect.poll(() => page.evaluate(() => (window as unknown as { words: string[] }).words)).toContain('あたらしい しまに なったよ');
  }
});

test('without WebGL the page says so', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, t: string, o?: unknown) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, t: string, o?: unknown) {
      return t.startsWith('webgl') ? null : get.call(this, t, o);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto('./');
  await expect(page.getByText('この ブラウザでは あそべません')).toBeVisible();
  await expect(page.getByRole('button', { name: 'もういちど よみこむ' })).toBeVisible();
  await expect(page.locator('#boot')).toHaveCount(0);
});

test('the bloom never takes longer than three seconds, a tap hurries it, and the next throw can be aimed during a chain', async ({ page }) => {
  await open(page);
  await startGame(page);
  const r = await run(page, (d) => {
    d.freeze(true);
    const times: number[] = [];
    let aimed = 0, quick = 99;
    for (let seed = 1; seed <= 8; seed++) {
      d.start(seed, 1);
      d.step(100);
      for (let i = 0; i < 9 && d.state().phase === 'play'; i++) {
        const c = d.advise('plan:match')!;
        d.act(c);
        d.step(45);
        const s = d.state();
        if (s.rolling && s.phase === 'play' && d.act({ type: 'aim', slot: 0, cell: s.board.findIndex((v) => v >= 0) })) aimed++;
        d.act({ type: 'aim', cell: -1 });
        for (let k = 0; k < 900 && d.state().rolling && d.state().phase === 'play'; k++) d.step(1);
        let n = 0, on = false;
        for (let k = 0; k < 1500 && d.state().phase === 'show'; k++) {
          d.step(1);
          on ||= d.state().ui.word === 'はな ひらけ！';
          if (on) n++;
          if (seed === 8 && on) d.act({ type: 'hurry' });
        }
        if (n && seed === 8) quick = n / 60;
        else if (n) times.push(n / 60);
      }
    }
    return { times, aimed, quick };
  }, 0);
  expect(r.times.length).toBeGreaterThanOrEqual(6);
  expect(Math.max(...r.times)).toBeLessThanOrEqual(3);
  expect(r.quick).toBeLessThan(1);
  expect(r.aimed).toBeGreaterThan(0);
});

test('words, numbers and cards stay on the page; cards and buttons are big enough', async ({ page }) => {
  await open(page);
  await startGame(page);
  const vp = page.viewportSize()!;
  const inside = async (what: string): Promise<void> => {
    for (const e of await page.locator(what).all()) {
      const b = (await e.boundingBox())!;
      expect(b.x, what).toBeGreaterThanOrEqual(-1);
      expect(b.x + b.width, what).toBeLessThanOrEqual(vp.width + 1);
      expect(b.y, what).toBeGreaterThanOrEqual(0);
      expect(b.y + b.height, what).toBeLessThanOrEqual(vp.height + 1);
    }
  };
  await page.evaluate(() => {
    const d = window.__dbg as unknown as Dbg & { offer(ids: string[]): void; jump(n: number): void };
    d.freeze(true);
    d.jump(5);
    d.grant(['pw2']);
    d.step(100);
  });
  for (const q of ['.k-shelf', '.k-score', '.k-goal', '.k-sum', '.k-fav', '.k-left']) await inside(q);
  const shelf = (await page.locator('.k-shelf').boundingBox())!, sound = (await page.locator('.gs-hud .gs-btn').first().boundingBox())!;
  expect(shelf.x + shelf.width).toBeLessThanOrEqual(sound.x + 1);
  await page.evaluate(() => {
    const d = window.__dbg as unknown as Dbg & { offer(ids: string[]): void };
    d.offer(['p3', 'p4', 't4']);
    d.step(60);
  });
  await inside('.k-card');
  await inside('.k-gifts h2');
  await inside('.k-nextgoal');
  for (const e of await page.locator('.k-card').all()) {
    expect((await e.boundingBox())!.height).toBeGreaterThanOrEqual(88);
    expect(await e.locator('.txt').evaluate((x) => x.scrollWidth <= x.clientWidth + 1 && x.scrollHeight <= x.clientHeight + 1)).toBe(true);
  }
});

test('with reduced motion the game plays on, calmly', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const problems = watchProblems(page);
  await open(page);
  await startGame(page);
  await run(page, (d) => {
    d.freeze(true);
    d.start(3, 1);
    d.step(100);
    d.act(d.advise('plan:match'));
    d.step(400);
  }, 0);
  expect((await state(page)).cmds).toBe(1);
  expect(problems()).toEqual([]);
});
