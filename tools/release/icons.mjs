// Renders the home-screen icons, the favicon and the social card from tools/release/icon-art.mjs.
//   npm run icons
// Writes public/icons/{icon-512,icon-192,icon-maskable-512,apple-touch-icon,favicon}.png and
// public/social-card.png (1200x630). All opaque: iOS paints transparent icons black.
import fs from 'node:fs';
import path from 'node:path';
import { launch, GAME, openPhone, ROOT, serve, SIZES } from '../browser.mjs';
import { card, icon } from './icon-art.mjs';

const out = path.join(ROOT, 'public');
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
const { url, stop } = await serve(); // the pictures come from the built game
const browser = await launch('chromium');
try {
  const game = await (await openPhone(browser, SIZES[1], { serviceWorkers: 'block' })).newPage();
  await game.goto(`${url}?dbg=1`);
  await game.waitForFunction(() => window.__dbg);
  const sheet = await game.evaluate(() => window.__dbg.cast());
  const shoot = async (file, w, h, body, css = '') => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;overflow:hidden;background:${GAME.themeColor}}svg{display:block}${css}</style>${body}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(out, file) });
    await page.close();
    console.log(`${file} ${w}x${h} ${Math.round(fs.statSync(path.join(out, file)).size / 1024)} KB`);
  };
  const svg = (size, zoom) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">${icon(zoom, sheet)}</svg>`;
  await shoot('icons/icon-512.png', 512, 512, svg(512, 1));
  await shoot('icons/icon-192.png', 192, 192, svg(192, 1));
  await shoot('icons/apple-touch-icon.png', 180, 180, svg(180, 1));
  await shoot('icons/favicon.png', 64, 64, svg(64, 1.08));
  // the platform may crop a maskable icon to a circle of 80 % of the width
  await shoot('icons/icon-maskable-512.png', 512, 512, svg(512, 0.76));
  await shoot(
    'social-card.png', 1200, 630,
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">${card(sheet)}</svg><h1>${GAME.title}</h1>`,
    'h1{position:absolute;left:0;right:0;top:34px;text-align:center;font:900 132px "Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif;color:#fff;-webkit-text-stroke:22px #3b2470;paint-order:stroke fill}',
  );
} finally {
  await browser.close();
  stop();
}
