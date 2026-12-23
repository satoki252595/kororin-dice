// What tools/shots.mjs photographs. `setup(page, size)` runs after the title was tapped (unless
// `play: false`) with the sim frozen: use __dbg.act() and __dbg.step(n) to get to the moment.
export const scenes = [
  { label: 'title', play: false },
  { label: 'play', seed: 11, setup: (p) => p.evaluate(() => void window.__dbg.step(60)) },
  {
    label: 'rolling',
    seed: 12,
    setup: (p) =>
      p.evaluate(() => {
        for (let i = 0; i < 6; i++) {
          window.__dbg.act({ t: 'tap', c: 1 + (i % 5), r: 1 + i });
          window.__dbg.step(5);
        }
      }),
  },
  { label: 'paused', seed: 11, setup: (p) => p.locator('.gs-hud .gs-btn').nth(1).tap() },
];
