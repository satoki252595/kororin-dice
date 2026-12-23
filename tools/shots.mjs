// A labelled set of screenshots at the three phone sizes, plus one contact sheet per engine.
//   npm run build && npm run shots [-- --engine=chromium|webkit --only=label,label --out=.scratch/shots]
// What is photographed is listed in tools/scenes.mjs. The sim and all animation are frozen, so
// the same build gives the same pictures.
import fs from 'node:fs';
import path from 'node:path';
import { launch, openPhone, option, ROOT, serve, SIZES, startGame } from './browser.mjs';
import { scenes } from './scenes.mjs';

const engine = option('engine', 'chromium');
const only = option('only')?.split(',');
const [w, h] = option('size', '').split('x').map(Number);
const sizes = w ? SIZES.filter((s) => s.width === w).concat(SIZES.some((s) => s.width === w) ? [] : [{ name: `${w}x${h}`, width: w, height: h, dpr: 2 }]) : SIZES;
const out = path.resolve(ROOT, option('out', '.scratch/shots'), engine);
fs.mkdirSync(out, { recursive: true });
const { url, stop } = await serve();
const browser = await launch(engine);
const made = [];
try {
  await Promise.all(
    sizes.map(async (size) => {
      const queue = scenes.filter((s) => !only || only.includes(s.label));
      const one = async () => {
       for (let s; (s = queue.shift());) {
        const ctx = await openPhone(browser, size, { serviceWorkers: 'block' });
        const page = await ctx.newPage();
        page.on('pageerror', (e) => console.error(`${s.label} ${size.name}: ${e.message}`));
        await page.goto(`${url}?dbg=1&quality=off`);
        await page.waitForFunction(() => window.__dbg);
        if (s.play !== false) {
          await startGame(page);
          await page.evaluate(([seed, stage]) => {
            window.__dbg.freeze(true);
            window.__dbg.start(seed, stage);
          }, [s.seed ?? 1, s.stage ?? 1]);
        }
        else await page.waitForTimeout(500); // the title needs its first pictures
        await s.setup?.(page, size);
        await page.evaluate(() => window.__dbg.freeze(true));
        const file = path.join(out, `${s.label}-${size.name}.png`);
        await page.screenshot({ path: file });
        made.push({ label: s.label, size: size.name, file });
        await ctx.close();
       }
      };
      await Promise.all([one(), one(), one()]);
    }),
  );
  const order = (a) => scenes.findIndex((s) => s.label === a.label) * 10 + sizes.findIndex((s) => s.name === a.size);
  made.sort((a, b) => order(a) - order(b));
  const page = await browser.newPage({ viewport: { width: 3 * 300 + 40, height: 800 } });
  const cells = made.map((m) => `<figure><img src="data:image/png;base64,${fs.readFileSync(m.file).toString('base64')}"><figcaption>${m.label} ${m.size}</figcaption></figure>`);
  await page.setContent(`<style>body{margin:10px;display:grid;grid-template-columns:repeat(3,300px);gap:10px;font:14px sans-serif}figure{margin:0}img{width:300px;display:block}</style>${cells.join('')}`);
  await page.screenshot({ path: path.join(out, 'sheet.png'), fullPage: true });
} finally {
  await browser.close();
  stop();
}
for (const m of made) console.log(path.relative(ROOT, m.file));
console.log(path.relative(ROOT, path.join(out, 'sheet.png')));
