// What tools/shots.mjs photographs. `setup(page, size)` runs after the title was tapped (unless
// `play: false`) with the sim frozen: __dbg.act() and __dbg.step(n) lead to the moment.
// `sheet: true` = on the contact sheet of a round (tools/sheet.mjs).
const step = (p, n) => p.evaluate((k) => window.__dbg.step(k), n);
const act = (p, c) => p.evaluate((k) => window.__dbg.act(k), c);
/** Step until a word is shouted, or a phase begins. */
const until = (p, o) => p.evaluate(({ word, phase }) => {
  const d = window.__dbg;
  for (let i = 0; i < 2400; i++) {
    const s = d.state();
    if (word ? (s.ui.word ?? '').includes(word) : s.phase === phase) return;
    d.step(1);
  }
  throw new Error(`never came: ${word ?? phase}`);
}, o);
/** Aim the lit spot with the biggest total, or throw there. */
const best = async (p, go) => {
  const c = await p.evaluate(() => window.__dbg.advise('plan:match'));
  await act(p, { ...c, type: go ? 'throw' : 'aim' });
};
const jump = async (p, n) => {
  await p.evaluate((k) => window.__dbg.jump(k), n);
  await step(p, 130);
};
const team = async (p) => {
  await p.evaluate(() => window.__dbg.grant(['pw1', 'p1', 'f5', 'mo1']));
  await step(p, 130);
};
/** Throw where nothing pops, until the run is lost. */
const lose = (p, word) => p.evaluate((w) => {
  const d = window.__dbg;
  for (let i = 0; i < 6000; i++) {
    const s = d.state();
    if (w ? (s.ui.word ?? '').includes(w) : s.phase === 'miss') return;
    if (s.phase === 'miss') d.act({ type: 'again' });
    else if (s.ready && !s.rolling) d.act({ type: 'throw', slot: 1, cell: s.board.findIndex((v, k) => v >= 0 && !s.lit.includes(k)) });
    d.step(1);
  }
}, word);
const king = async (p) => {
  await jump(p, 6);
  await act(p, { type: 'throw', slot: 1, cell: 19 });
};

const lesson = async (p, n) => {
  await p.evaluate(() => window.__dbg.lesson(5));
  await step(p, n);
};

export const scenes = [
  { label: 'title', play: false, sheet: true },
  { label: 'lesson', sheet: true, setup: (p) => lesson(p, 110) },
  { label: 'lesson-aim', setup: async (p) => { await lesson(p, 110); await best(p); await step(p, 20); } },
  { label: 'plus-one', sheet: true, setup: async (p) => { await lesson(p, 110); await best(p, true); await step(p, 88); } },
  { label: 'three', sheet: true, setup: async (p) => { await lesson(p, 110); await best(p, true); await until(p, { word: 'そろった' }); await step(p, 22); } },
  { label: 'order', sheet: true, setup: async (p) => { await lesson(p, 110); await p.evaluate(() => { const s = window.__dbg.state(); window.__dbg.act({ type: 'throw', slot: 1, cell: s.faint[0] ?? s.lit[0] }); }); await step(p, 420); } },
  { label: 'banner', seed: 5, setup: async (p) => { await until(p, { word: 'ばい！' }); await step(p, 20); } },
  { label: 'arrive', seed: 5, setup: (p) => step(p, 24) },
  { label: 'play', seed: 5, setup: (p) => step(p, 110) },
  { label: 'aim', seed: 5, sheet: true, setup: async (p) => { await step(p, 110); await best(p); await step(p, 20); } },
  { label: 'fly', seed: 5, setup: async (p) => { await step(p, 110); await best(p, true); await step(p, 10); } },
  { label: 'roll', seed: 5, sheet: true, setup: async (p) => { await step(p, 110); await best(p, true); await step(p, 32); } },
  { label: 'chain', seed: 5, sheet: true, setup: async (p) => { await step(p, 110); await best(p, true); await step(p, 100); } },
  { label: 'team', seed: 5, sheet: true, setup: async (p) => { await team(p); await best(p); await step(p, 20); } },
  { label: 'teamwork', seed: 5, sheet: true, setup: async (p) => { await team(p); await best(p, true); await step(p, 104); } },
  { label: 'bloom', seed: 5, sheet: true, setup: async (p) => { await team(p); await best(p, true); await until(p, { word: 'はな ひらけ' }); await step(p, 28); } },
  { label: 'clear', seed: 5, sheet: true, setup: async (p) => { await team(p); await best(p, true); await until(p, { word: 'しま クリア' }); await step(p, 40); } },
  { label: 'gift', seed: 5, sheet: true, setup: async (p) => { await team(p); await p.evaluate(() => window.__dbg.offer(['p2', 't1', 'f2'])); await step(p, 90); } },
  { label: 'gift-pair', seed: 5, setup: async (p) => { await p.evaluate(() => { window.__dbg.grant(['pw3', 'mo1']); window.__dbg.offer(['p3', 'f3', 't2']); }); await step(p, 90); } },
  { label: 'isle2', seed: 5, setup: (p) => jump(p, 2) },
  { label: 'isle3', seed: 5, sheet: true, setup: (p) => jump(p, 3) },
  { label: 'isle4', seed: 5, sheet: true, setup: async (p) => { await jump(p, 4); await best(p, true); await step(p, 75); } },
  { label: 'isle5', seed: 5, setup: async (p) => { await jump(p, 5); await best(p); await step(p, 20); } },
  { label: 'miss', seed: 4, sheet: true, setup: async (p) => { await lose(p); await step(p, 40); } },
  { label: 'comfort', seed: 4, setup: async (p) => { await lose(p, 'でも'); await step(p, 12); } },
  { label: 'king', seed: 5, sheet: true, setup: async (p) => { await jump(p, 6); await act(p, { type: 'aim', slot: 1, cell: 19 }); await step(p, 20); } },
  { label: 'slam', seed: 5, sheet: true, setup: async (p) => { await king(p); await step(p, 72); } },
  { label: 'adding', seed: 5, setup: async (p) => { await king(p); await until(p, { word: '+' }); await step(p, 20); } },
  { label: 'finale', seed: 5, sheet: true, setup: async (p) => { await king(p); await until(p, { word: 'だい ばく' }); await step(p, 26); } },
  { label: 'result', seed: 5, sheet: true, setup: async (p) => { await king(p); await until(p, { phase: 'over' }); await step(p, 50); } },
  { label: 'lost', seed: 4, setup: async (p) => { await lose(p, 'でも'); await step(p, 260); await act(p, { type: 'throw', slot: 1, cell: 19 }); await until(p, { phase: 'over' }); await step(p, 50); } },
  { label: 'paused', seed: 5, setup: async (p) => { await team(p); await p.locator('.gs-hud .gs-btn').nth(1).tap(); } },
];
