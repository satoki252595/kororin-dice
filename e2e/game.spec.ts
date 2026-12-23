/** The game on the production build, played with real pointer input at the three phone sizes. */
import { expect, test, type Page } from '@playwright/test';
import { open, START, startGame, watchProblems } from './helpers';

interface State {
  phase: string; corePhase: string; ready: boolean; rolling: boolean; island: number; hearts: number; seed: number; board: number[]; hand: number[]; petals: number[]; bank: number; reached: number; goal: number;
  lit: number[]; shown: number[]; order: string[]; offer: string[]; score: number; over: boolean; win: boolean; best: number; cmds: number; aim: { slot: number; cell: number } | null; throwsLeft: number;
  ui: { shown: number; real: number; guess: number | null; word: string | null };
}
type Point = { x: number; y: number };
type Dbg = { state(): State; act(c: unknown): boolean; step(n: number): void; freeze(b: boolean): void; start(s: number, n: number): void; speed(n: number): void; cellAt(i: number): Point; handAt(s: number): Point; advise(name: string): { type: string; slot: number; cell: number; i: number } | null; grant(ids: string[]): void };
const run = <T, A>(page: Page, f: (d: Dbg, a: A) => T, a: A): Promise<T> => page.evaluate(({ src, a: arg }) => (0, eval)(`(${src})`)(window.__dbg, arg) as T, { src: f.toString(), a }) as Promise<T>;
const state = (page: Page): Promise<State> => run(page, (d) => d.state(), 0);

/** Flick a die from the tray with the thumb: the die runs 2.6 times as far as the finger. */
async function flick(page: Page, slot: number, cell: number): Promise<State> {
  const [h, c] = await run(page, (d, [s, i]) => [d.handAt(s!), d.cellAt(i!)] as const, [slot, cell]);
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  await page.mouse.move(h.x + (c.x - h.x) / 5.2, h.y + (c.y - h.y) / 5.2, { steps: 3 });
  await page.mouse.move(h.x + (c.x - h.x) / 2.6, h.y + (c.y - h.y) / 2.6, { steps: 3 });
  // the preview is drawn with the next frame
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const aimed = await state(page);
  await page.mouse.up();
  return aimed;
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
  test.setTimeout(150_000);
  const problems = watchProblems(page);
  await open(page);
  await startGame(page);
  await run(page, (d) => d.speed(3), 0);
  let gifts = 0, throws = 0, king = false;
  const end = Date.now() + 130_000;
  for (let s = await state(page); s.phase !== 'over' && Date.now() < end; s = await state(page)) {
    if (s.phase === 'miss') await page.getByRole('button', { name: 'もういちど' }).tap();
    else if (s.phase === 'gift') {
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
  await expect(page.getByText('めあてまで あと')).toBeVisible();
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
