// One contact sheet of the key moments (scenes with `sheet: true`) at 402x714.
//   npm run build && npm run shots -- --engine=webkit --size=402x714 && node tools/sheet.mjs --to=file.png
import fs from 'node:fs';
import path from 'node:path';
import { launch, option, ROOT } from './browser.mjs';
import { scenes } from './scenes.mjs';

const size = option('size', '402x714'), dir = path.resolve(ROOT, option('from', '.scratch/shots/webkit'));
const list = scenes.filter((s) => s.sheet || option('all') === 'yes'), cols = Number(option('cols', 8));
// pictures of an older build must not pass as new ones
const built = fs.statSync(path.join(ROOT, 'dist/index.html')).mtimeMs, old = list.filter((s) => !fs.existsSync(path.join(dir, `${s.label}-${size}.png`)) || fs.statSync(path.join(dir, `${s.label}-${size}.png`)).mtimeMs < built);
if (old.length) throw new Error(`run tools/shots.mjs again, missing or older than the build: ${old.map((s) => s.label).join(', ')}`);
const browser = await launch('chromium');
try {
  const page = await browser.newPage({ viewport: { width: cols * 290 + 20, height: 800 } });
  const pic = (l) => `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(dir, `${l}-${size}.png`)).toString('base64')}"><figcaption>${l}</figcaption></figure>`;
  await page.setContent(`<style>body{margin:10px;display:grid;grid-template-columns:repeat(${cols},280px);gap:10px;font:14px sans-serif;background:#222;color:#fff}figure{margin:0}img{width:280px;display:block;border-radius:10px}</style>${list.map((s) => pic(s.label)).join('')}`);
  await page.screenshot({ path: path.resolve(ROOT, option('to', '.scratch/sheet.png')), fullPage: true });
} finally {
  await browser.close();
}
