// Shared by the scripts that drive a browser: the three phone sizes, a server for a build, pages.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { chromium, webkit } from '@playwright/test';
import { hush } from './silence.mjs';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const GAME = JSON.parse(fs.readFileSync(path.join(ROOT, 'game.config.json'), 'utf8'));

/** Visible page of Safari: iPhone SE (3rd), iPhone 16/17, the largest Pro Max. */
export const SIZES = [
  { name: '375x549', width: 375, height: 549, dpr: 2 },
  { name: '402x714', width: 402, height: 714, dpr: 3 },
  { name: '440x796', width: 440, height: 796, dpr: 3 },
];

export const freePort = () =>
  new Promise((ok, no) => {
    const s = net.createServer();
    s.once('error', no);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

/** Serve a build folder on a free port; resolves to { url, stop }. */
export async function serve(dir = path.join(ROOT, 'dist')) {
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`no build in ${dir}: run "npm run build" first`);
  const port = await freePort();
  const p = spawn(process.execPath, [path.join(ROOT, 'tools/serve.mjs'), String(port), dir, GAME.publicBase], { stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}${GAME.publicBase}`;
  for (let i = 0; i < 50; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return { url, stop: () => p.kill() };
    await new Promise((r) => setTimeout(r, 100));
  }
  p.kill();
  throw new Error('the server did not start');
}

/** A browser whose pages make no sound. */
export const launch = async (name = 'chromium') =>
  hush(await (name === 'webkit' ? webkit.launch() : chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })));

export function openPhone(browser, size, more = {}) {
  return browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dpr, isMobile: true, hasTouch: true, ...more });
}

/** Tap the title away and wait until the game runs. */
export async function startGame(page) {
  if (!(await page.evaluate(() => window.__silent))) throw new Error('this page would make a sound');
  // who has finished a run gets the home instead of a title that is one big button
  const own = page.locator('.k-home [data-play=resume], .k-home [data-play=new]');
  if (await own.count()) await own.tap();
  else await page.locator('.gs-start-gate').tap({ position: { x: 60, y: 120 } });
  await page.waitForFunction(() => !document.querySelector('.gs-start-gate') && !window.__dbg?.shell().paused);
}

export const option = (name, fallback) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : fallback;
};
