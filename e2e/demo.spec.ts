/** Smoke test of the demo scene. Replace it together with src/demo/. */
import { expect, test } from '@playwright/test';
import { open, shell, startGame, watchProblems } from './helpers';

interface State {
  rolls: number;
  chain: number;
  heat: number;
  yaw: number;
  dice: { c: number; r: number; top: number; rolling: boolean }[];
  draw: { calls: number };
}

test('a tap rolls the die under the finger, a drag swings the camera, heat brings the fever layer', async ({ page }) => {
  const problems = watchProblems(page);
  await open(page);
  await startGame(page);
  const state = () => page.evaluate(() => window.__dbg!.state() as State);
  const vp = page.viewportSize()!;

  // a real tap on a die that has room to roll
  const s = await state();
  expect(s.dice).toHaveLength(45);
  const taken = new Set(s.dice.map((d) => `${d.c},${d.r}`));
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < 7 && r < 8 && !((c === 0 || c === 6) && (r === 0 || r === 7));
  const i = s.dice.findIndex((d) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, z]) => inside(d.c + x!, d.r + z!) && !taken.has(`${d.c + x!},${d.r + z!}`)));
  const at = await page.evaluate(([c, r]) => (window.__dbg!.cellAt as (c: number, r: number) => { x: number; y: number })(c!, r!), [s.dice[i]!.c, s.dice[i]!.r]);
  await page.touchscreen.tap(at.x, at.y);
  await expect.poll(async () => (await state()).rolls).toBe(1);
  await expect.poll(async () => (await state()).dice[i]!.rolling).toBe(false);
  const d = (await state()).dice[i]!;
  expect(Math.abs(d.c - s.dice[i]!.c) + Math.abs(d.r - s.dice[i]!.r)).toBe(1);
  expect(d.top).not.toBe(s.dice[i]!.top);

  // a drag
  await page.mouse.move(vp.width * 0.3, vp.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(vp.width * 0.7, vp.height * 0.5, { steps: 8 });
  expect(Math.abs((await state()).yaw)).toBeGreaterThan(0.2);
  await expect.poll(async () => (await shell(page)).timeScale).toBeLessThan(0.5);
  await page.mouse.up();
  await expect.poll(async () => (await shell(page)).timeScale).toBe(1);
  await expect.poll(async () => Math.abs((await state()).yaw)).toBeLessThan(0.01);

  // a chain, then the fever layer
  await page.evaluate(() => {
    for (let k = 0; k < 9; k++) {
      window.__dbg!.act({ t: 'tap', c: k % 7, r: (k * 3) % 8 });
      window.__dbg!.step(6);
    }
  });
  expect((await state()).chain).toBeGreaterThanOrEqual(8);
  expect((await state()).draw.calls).toBeLessThan(45); // the dice are instances of one mesh
  await expect.poll(() => page.evaluate(() => (window.__dbg!.audio() as { mix: number }).mix), { timeout: 10_000 }).toBeGreaterThan(0.95);
  expect(problems()).toEqual([]);
});
