// Frame-time probe: plays the scene for some seconds at each phone size and prints the numbers.
//   npm run build && npm run frametime [-- --seconds=8 --throttle=4 --engine=chromium|webkit --max-p95=20 --screen=king|gift|choose --query=film=2]
// `--throttle` slows the CPU (Chromium only) as a rough stand-in for a phone. Sizes run one
// after the other: together they would measure each other. Exit 1 above --max-p95 (if given).
// A headless browser on a Mac is no iPhone: use this to compare two builds, not as a promise.
import { launch, openPhone, option, serve, SIZES, startGame } from './browser.mjs';
import { busy } from './busy.mjs';

const seconds = Number(option('seconds', 8));
const throttle = Number(option('throttle', 4));
const engine = option('engine', 'chromium');
const screen = option('screen', 'king'), query = option('query', '');
const maxP95 = Number(option('max-p95', Infinity));
const { url, stop } = await serve();
const browser = await launch(engine);
let bad = false;
try {
  console.log(`${engine}${engine === 'chromium' ? `, CPU slowed ${throttle}x` : ''}, ${seconds} s each, screen "${screen}" ${query}`);
  for (const size of SIZES) {
    const ctx = await openPhone(browser, size, { serviceWorkers: 'block' });
    const page = await ctx.newPage();
    await page.goto(`${url}?dbg=1&${query}`);
    await page.waitForFunction(() => window.__dbg);
    if (engine === 'chromium' && throttle > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await startGame(page);
    await page.waitForTimeout(700);
    await page.evaluate(() => window.__dbg.fpsReset());
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) await busy(page, screen);
    const r = await page.evaluate(() => ({ ...window.__dbg.fps(), level: window.__dbg.shell().qualityLevel, gl: (() => {
      const c = document.createElement('canvas').getContext('webgl2');
      const e = c?.getExtension('WEBGL_debug_renderer_info');
      return e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?';
    })() }));
    if (size === SIZES[0]) console.log(`GPU: ${r.gl}`);
    const n = (x) => x.toFixed(1).padStart(6);
    console.log(`${size.name}  fps ${n(r.fps)}  mean ${n(r.meanMs)}  p95 ${n(r.p95Ms)}  worst 1% ${n(r.worst1pctMs)}  max ${n(r.maxMs)} ms  frames ${r.frames}  resolution step ${r.level}`);
    if (r.p95Ms > maxP95) bad = true;
    await ctx.close();
  }
} finally {
  await browser.close();
  stop();
}
if (bad) console.log(`FAIL: p95 above ${maxP95} ms`);
process.exitCode = bad ? 1 : 0;
