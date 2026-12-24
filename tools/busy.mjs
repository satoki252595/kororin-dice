// What the frame-time probe (tools/frametime.mjs --screen=...) looks at, again and again.
const screens = {
  // the busiest moment: the King slams the island, chains run, the whole crowd jumps up and the
  // fireworks go off (about 9 seconds per round)
  king: () => {
    const d = window.__dbg, s = d.state();
    if (s.phase === 'play' && s.corePhase === 'king' && s.ready) d.act({ type: 'throw', slot: 1, cell: 19 });
    else if (s.phase === 'over' || s.corePhase !== 'king') if (s.phase !== 'show') d.jump(6);
  },
  // three moving cards over the island
  gift: () => {
    const d = window.__dbg;
    if (d.state().phase !== 'gift') d.offer(['p3', 'f3', 't2']);
  },
  // choosing: every new die in the hand has the chains of all its spots counted
  choose: () => {
    const d = window.__dbg, s = d.state();
    if (s.phase !== 'play') d.start(5, 1);
    else if (s.lit.length < 25) d.start((s.seed % 50) + 1, 1);
    else for (const slot of [0, 1, 2]) d.act({ type: 'aim', slot, cell: s.lit[0] }), d.act({ type: 'aim', cell: -1 });
  },
};
export async function busy(page, screen = 'king') {
  await page.evaluate(screens[screen]);
  await page.waitForTimeout(250);
}
