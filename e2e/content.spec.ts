/** Home, leaders, map, island of the day, picture book and share picture, with real taps. */
import { expect, type Page } from '@playwright/test';
import { calm, open, startGame, test, watchProblems } from './helpers';

interface State { phase: string; corePhase: string; ready: boolean; seed: number; cmds: number; island: number; twist: { id: string } | null; theme: string; leader: string | null; map: { twist: string }[]; plan: { mode: string; map: boolean; stake: number; day: string | null; leader: string | null }; score: number; goal: number }
type Dbg = { state(): State; act(c: unknown): boolean; step(n: number): void; freeze(b: boolean): void; jump(n: number, o?: object): void; play(o: object): void; home(): void; edit(o: object): void; save(): { got: string[]; wear: string[]; best: number; stamps: string[]; done: number; run: object | null; dayRun: object | null }; grant(ids: string[]): void; advise(p: string): unknown; sharing(): boolean };
const run = <T, A>(page: Page, f: (d: Dbg, a: A) => T, a: A): Promise<T> => page.evaluate(({ src, a: arg }) => (0, eval)(`(${src})`)(window.__dbg, arg) as T, { src: f.toString(), a }) as Promise<T>;
const state = (page: Page): Promise<State> => run(page, (d) => d.state(), 0);
const ARMED = 700;
const played = { runs: 5, done: 4, wins: 2, best: 86_565_770, stake: 2, isles: 14, taken: ['pw1'], seen: ['pw1', 't2'], got: ['hanakazari', 'ribon'], fresh: ['ribon'], lands: { hara: 60000 } };

/** To the result: the King falls at once. */
async function toResult(page: Page, o: object = {}): Promise<void> {
  await run(page, (d, plan) => {
    d.freeze(true);
    d.jump(6, plan);
    d.step(120);
    d.act({ type: 'throw', slot: 1, cell: 19 });
    for (let i = 0; i < 600 && d.state().phase !== 'over'; i++) d.step(5);
    d.step(120);
    d.freeze(false);
  }, o);
  await page.waitForTimeout(ARMED);
}
/** Clear the first island and take a gift: the map opens. */
const toMap = (page: Page): Promise<string> => run(page, (d) => {
  d.freeze(true);
  d.play({ map: true, seed: 5, leader: 'usa' });
  // only real throws: the run must be the same after a reload
  for (let i = 0; i < 1500 && d.state().phase !== 'gift'; i++) {
    if (d.state().ready) d.act(d.advise('plan:match'));
    d.step(5);
  }
  d.step(40);
  d.act({ type: 'gift', i: 0 });
  for (let i = 0; i < 100 && d.state().phase !== 'map'; i++) d.step(5);
  d.step(40);
  d.freeze(false);
  return d.state().phase;
}, 0);

async function onPage(page: Page, what: string, tall = 44): Promise<void> {
  const vp = page.viewportSize()!;
  const list = await page.locator(what).all();
  expect(list.length, what).toBeGreaterThan(0);
  for (const e of list) {
    const b = (await e.boundingBox())!;
    expect(b.x, what).toBeGreaterThanOrEqual(-1);
    expect(b.x + b.width, what).toBeLessThanOrEqual(vp.width + 1);
    expect(b.y, what).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height, what).toBeLessThanOrEqual(vp.height + 1);
    expect(b.height, what).toBeGreaterThanOrEqual(tall);
  }
}

test('from the first result to the home, a leader, and a run with a map', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page);
  await startGame(page);
  await toResult(page);
  await expect(page.getByText('つぎは 2にんめの リーダー')).toBeVisible();
  await onPage(page, '.k-sheet button, .k-homebtn');
  await onPage(page, '.k-sheet, .k-newitem', 34);
  await page.getByRole('button', { name: 'ホーム' }).tap();
  await calm(page);
  await expect(page.locator('.k-home')).toBeVisible();
  await onPage(page, '.k-home button', 40);
  await expect(page.getByRole('button', { name: 'とめる' })).toBeHidden();
  await page.locator('[data-leader=usa]').tap(); // not here yet
  await expect(page.getByText('あと 1かい あそぶと くるよ')).toBeVisible();
  await page.locator('[data-leader=piyo]').tap();
  await expect(page.getByText('はなの よこに なげると はなびら +1')).toBeVisible();
  await page.getByRole('button', { name: 'しまへ でかける' }).tap();
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  expect(await state(page)).toMatchObject({ leader: 'piyo', cmds: 0, goal: 33200, plan: { mode: 'free', map: true, stake: 1 } });
  await expect(page.locator('.k-lead')).toBeVisible();
  expect(problems()).toEqual([]);
});

test('the map: two islands, kept over a reload, and the picture is that of the twist', async ({ page }) => {
  await open(page);
  await startGame(page);
  expect(await toMap(page)).toBe('map');
  await page.waitForTimeout(ARMED); // the cards have come in
  await onPage(page, '.k-isle');
  const before = await state(page);
  expect(before.map.length).toBe(2);
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  await startGame(page);
  await expect.poll(async () => (await state(page)).phase).toBe('map');
  expect((await state(page)).map).toEqual(before.map);
  await page.waitForTimeout(ARMED);
  await page.locator('.k-isle').nth(1).tap();
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  const s = await state(page), picture = { mush: 'hara', wheel: 'sakura', cloud: 'umi', ice: 'yuki', candy: 'okashi' } as Record<string, string>;
  expect(s.twist!.id).toBe(before.map[1]!.twist);
  expect(s.theme).toBe(picture[s.twist!.id]);
});

test('the island of the day has a run of its own; the other run waits', async ({ page }) => {
  await open(page, '&day=2026-12-24');
  await startGame(page);
  await run(page, (d, p) => { d.edit(p); d.home(); }, played);
  await calm(page);
  await page.getByRole('button', { name: 'しまへ でかける' }).tap();
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  await run(page, (d) => d.act(d.advise('lit:random')), 0);
  const own = await state(page);
  await page.getByRole('button', { name: 'とめる' }).tap();
  await calm(page);
  await page.locator('.k-pause').getByRole('button', { name: 'ホーム' }).tap();
  await calm(page);
  await expect(page.getByText('こおりの こは まわらない')).toBeVisible();
  await page.locator('[data-play=day]').tap();
  await expect.poll(async () => (await state(page)).ready).toBe(true);
  expect((await state(page)).plan).toMatchObject({ mode: 'day', day: '2026-12-24', map: false });
  await toResult(page, { mode: 'day', day: '2026-12-24' });
  await expect(page.getByText('スタンプ +1')).toBeVisible();
  await page.getByRole('button', { name: 'ホーム' }).tap();
  await calm(page);
  await expect(page.getByText('スタンプ 1こ')).toBeVisible();
  await page.getByRole('button', { name: 'つづきから' }).tap();
  // its one throw may have cleared the island: then it goes on at the gifts
  await expect.poll(async () => (await state(page)).phase).toMatch(/play|gift/);
  expect(await state(page)).toMatchObject({ seed: own.seed, cmds: 1, plan: { mode: 'free' } });
});

test('the picture book dresses an animal, and it stays dressed', async ({ page }) => {
  await open(page);
  await startGame(page);
  await run(page, (d, p) => { d.edit(p); d.home(); }, played);
  await calm(page);
  await page.getByRole('button', { name: 'ずかん' }).tap();
  await calm(page);
  await onPage(page, '.k-book .tabs button, .k-book .who button, .k-book .top button');
  await page.locator('.k-book .who button').nth(1).tap();
  await page.locator('[data-item=ribon]').tap();
  await page.locator('[data-item=silk]').tap(); // not owned: only its rule
  await expect(page.getByText('「シルクハット」は')).toBeVisible();
  for (const [tab, text] of [['gifts', 'おくりものを タップ'], ['lands', 'はらっぱじま'], ['cast', 'きんの サイコロ']] as const) {
    await page.locator(`[data-tab=${tab}]`).tap();
    await expect(page.getByText(text)).toBeVisible();
    await onPage(page, '.k-book .foot', 20);
  }
  await page.getByRole('button', { name: 'もどる' }).tap();
  await calm(page);
  await page.reload();
  await page.waitForFunction(() => window.__dbg);
  expect((await run(page, (d) => d.save(), 0)).wear).toEqual(['', 'ribon', '', '', '', '']);
  await expect(page.locator('.k-bookbtn .k-new')).toHaveCount(0);
  await expect(page.locator('.k-home')).toBeVisible();
  // the picture book can be opened before any game has started, and the gate stays
  await page.getByRole('button', { name: 'ずかん' }).tap();
  await calm(page);
  await page.getByRole('button', { name: 'もどる' }).tap();
  await calm(page);
  await expect(page.locator('.gs-start-gate')).toHaveCount(1);
});

test('the picture of a run goes to the share sheet inside the tap, or is shown to keep', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shared: unknown[]; can: boolean };
    w.shared = [];
    w.can = true;
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => w.can });
    Object.defineProperty(navigator, 'share', { configurable: true, value: (d: { files: File[]; url?: string; text?: string }) => {
      w.shared.push({ active: navigator.userActivation?.isActive ?? true, type: d.files[0]!.type, size: d.files[0]!.size, keys: Object.keys(d) });
      return Promise.reject(new DOMException('closed', 'AbortError'));
    } });
  });
  await open(page);
  await startGame(page);
  await toResult(page);
  await expect.poll(() => run(page, (d) => d.sharing(), 0)).toBe(true);
  await page.getByRole('button', { name: 'みせる' }).tap();
  const [s] = await page.evaluate(() => (window as unknown as { shared: { active: boolean; type: string; size: number; keys: string[] }[] }).shared);
  expect(s).toMatchObject({ active: true, type: 'image/png', keys: ['files'] });
  expect(s!.size).toBeGreaterThan(50_000);
  await expect(page.locator('.k-shot')).toHaveCount(0);
  await page.evaluate(() => ((window as unknown as { can: boolean }).can = false));
  await page.getByRole('button', { name: 'みせる' }).tap();
  await expect(page.getByText('ながおしで ほぞん')).toBeVisible();
  await page.getByRole('button', { name: 'とじる' }).tap();
  await expect(page.locator('.k-shot')).toHaveCount(0);
});

test('a save of the last release opens the home with its best score', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('once')) localStorage.setItem('kororin-save', JSON.stringify({ v: 1, data: { runs: 4, wins: 1, best: 86565770, far: 5, seen: ['pw1'], told: ['pair'], music: true, effects: true, run: { rules: 2, seed: 5, cmds: [] } } }));
    sessionStorage.setItem('once', '1');
  });
  await open(page);
  await expect(page.getByText('さいこう 8656まん')).toBeVisible();
  await expect(page.locator('.k-home .flags')).toBeVisible();
  await startGame(page);
  await expect.poll(async () => (await state(page)).ready).toBe(true);
});
