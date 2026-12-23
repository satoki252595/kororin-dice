// The busiest moment again and again, for the frame-time probe: the King slams the island, chains
// run, the whole crowd jumps up and the fireworks go off (about 9 seconds per round).
export async function busy(page) {
  await page.evaluate(() => {
    const d = window.__dbg, s = d.state();
    if (s.phase === 'play' && s.corePhase === 'king' && s.ready) d.act({ type: 'throw', slot: 1, cell: 19 });
    else if (s.phase === 'over' || s.corePhase !== 'king') if (s.phase !== 'show') d.jump(6);
  });
  await page.waitForTimeout(250);
}
