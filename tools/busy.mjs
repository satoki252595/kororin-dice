// Keeps the scene busy for about a second, for the frame-time probe: taps and one drag.
export async function busy(page, { width, height }) {
  for (let i = 0; i < 4; i++) {
    await page.touchscreen.tap(width * (0.2 + 0.6 * Math.random()), height * (0.35 + 0.5 * Math.random()));
    await page.waitForTimeout(90);
  }
  await page.mouse.move(width * 0.3, height * 0.6);
  await page.mouse.down();
  await page.mouse.move(width * 0.7, height * 0.7, { steps: 10 });
  await page.mouse.move(width * 0.5, height * 0.4, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(150);
}
