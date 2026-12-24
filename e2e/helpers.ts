import { expect, type Page, test as plain } from '@playwright/test';
import type {} from '../src/shell/debug'; // window.__dbg typing
import { SILENCE } from '../tools/silence.mjs';

/** Every page of a test is silent: a headless WebKit plays through the speakers. */
export const test = plain.extend({
  context: async ({ context }, use) => {
    await context.addInitScript(SILENCE);
    await use(context);
  },
});
const silent = async (page: Page): Promise<void> => expect(await page.evaluate(() => (window as unknown as { __silent?: boolean }).__silent), 'no sound').toBe(true);

export const START = 'タップで はじめる';

/** Collects console errors, page errors and requests to other hosts from now on. */
export function watchProblems(page: Page): () => string[] {
  const out: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') out.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => out.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && u.hostname !== '127.0.0.1') out.push(`external request: ${u.href}`);
  });
  return () => out;
}

export async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`./?dbg=1${query}`);
  await page.waitForFunction(() => window.__dbg);
  await silent(page);
}

export async function startGame(page: Page): Promise<void> {
  await silent(page);
  // who has finished a run gets the home instead of a title that is one big button
  const own = page.locator('.k-home [data-play=resume], .k-home [data-play=new]');
  if (await own.count()) await own.tap();
  else await page.locator('.gs-start-gate').tap({ position: { x: 60, y: 120 } });
  await expect(page.locator('.gs-start-gate')).toHaveCount(0);
  await expect.poll(async () => (await shell(page)).paused).toBe(false);
}

/** A screen that has just come up ignores presses for a moment, so that a double tap does not go on into it. */
export const calm = (page: Page): Promise<void> => page.waitForTimeout(450);

export const shell = (page: Page) => page.evaluate(() => window.__dbg!.shell());

export const canvasRect = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('#gs-root canvas')!.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });

export async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((h) => {
    const d = document as unknown as Record<string, unknown>;
    if (h) {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    } else {
      delete d.visibilityState;
      delete d.hidden;
    }
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}
