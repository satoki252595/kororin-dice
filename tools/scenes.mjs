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

/** A won run that beats the best of its flag and of its leader. */
const records = async (p) => {
  await p.evaluate(() => { const d = window.__dbg; d.edit({ done: 12, wins: 3, stake: 2, best: 9e12, flags: { 1: 5 }, leads: { pao: 5 } }); d.jump(6, { seed: 5, leader: 'pao', stake: 1, recs: ['okashi'] }); });
  await step(p, 130);
  await act(p, { type: 'throw', slot: 1, cell: 19 });
  await until(p, { phase: 'over' });
  await step(p, 50);
};
/** Lost on island 1 by somebody who has a much better best. */
const lostRun = async (p, o) => {
  await p.evaluate((plan) => { const d = window.__dbg; d.edit({ done: 12, wins: 3, stake: 2, best: 9e12 }); d.play({ seed: 4, ...plan }); }, o);
  await lose(p, 'でも');
  await step(p, 260);
  await act(p, { type: 'throw', slot: 1, cell: 19 });
  await until(p, { phase: 'over' });
  await step(p, 50);
};

/** To the last throw of island 1, with nothing popped before. */
const last = async (p) => {
  await p.evaluate(() => {
    const d = window.__dbg;
    for (let i = 0; i < 3000 && !(d.state().ui.word ?? '').includes('さいごの'); i++) {
      const s = d.state();
      if (s.ready && !s.rolling && s.throwsLeft > 1) d.act({ type: 'throw', slot: 1, cell: s.board.findIndex((v, k) => v >= 0 && !s.lit.includes(k)) });
      d.step(1);
    }
  });
};
const lesson = async (p, n) => {
  await p.evaluate(() => window.__dbg.lesson(5));
  await step(p, n);
};

/** One island with a twist: on arrival, and with a throw aimed that moves something. */
const twist = async (p, force, throwIt) => {
  await p.evaluate((f) => window.__dbg.jump(2, { force: f, seed: 5 }), force);
  await step(p, 150);
  await p.evaluate(() => {
    const d = window.__dbg, s = d.state(), near = (c) => d.simulate(c);
    const cells = s.board.map((_, i) => i).filter((i) => s.board[i] >= -1);
    const score = (c) => { const r = near(c); return r ? r.moved + r.bounced * 6 + r.held * 2 + (r.candy ? 9 : 0) + (r.pops ? 1 : 0) : -1; };
    d.act({ type: 'aim', slot: 1, cell: cells.reduce((a, b) => (score(b) > score(a) ? b : a)) });
  });
  await step(p, 24);
  if (throwIt) {
    await p.evaluate(() => { const d = window.__dbg, { aim } = d.state(); d.act({ type: 'throw', ...aim }); });
    await step(p, throwIt);
  }
};
const toMap = async (p) => {
  await p.evaluate(() => { const d = window.__dbg; d.play({ map: true, seed: 5, leader: 'usa' }); d.grant(['pw1', 'p1', 'f5', 'mo1']); });
  await step(p, 130);
  await best(p, true);
  await until(p, { phase: 'gift' });
  await step(p, 60);
  await act(p, { type: 'gift', i: 0 });
  await until(p, { phase: 'map' });
  await step(p, 60);
};
/** The save of somebody who has played for a while. */
const old = (o = {}) => ({
  runs: 14, done: 13, wins: 3, best: 252870000, far: 5, taken: ['pw1', 'p1', 'f5', 'mo1', 'p3', 't2', 'pw3', 'f3', 'pw0', 't1'], seen: ['pw1', 'p1', 'f5', 'mo1', 'p3', 't2', 'pw3', 'f3', 'pw0', 't1', 'pw2', 'pw4', 'mo2', 'f2', 'p5', 't4'],
  isles: 38, pops: [820, 910, 640, 705, 390, 388], gold: 7, chain: [6, 9, 5, 7, 4, 3], led: [0, 2, 0, 1, 0, 0], lands: { hara: 1240000, sakura: 8820000, yuki: 31500000, okashi: 9100000 }, leads: { usa: 252870000, buu: 90100000 }, flags: { 0: 252870000, 1: 181000000, 2: 64300000 }, leader: 'usa', flag: 2, stake: 3,
  got: ['hanakazari', 'hoshi', 'ribon', 'goggle', 'clover', 'propeller', 'tongari', 'suzu', 'happa', 'heart', 'candy', 'maru', 'futaba', 'majo', 'wakka', 'muffler', 'choutai'], fresh: ['choutai'], wear: ['wakka', 'ribon', 'suzu', 'propeller', 'choutai', 'majo'], stamps: ['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-20'], ...o,
});
const home = async (p, o, more) => {
  await p.evaluate((d) => { window.__dbg.edit(d); window.__dbg.home(); }, old(o));
  await step(p, 60);
  if (more) await more();
};

export const scenes = [
  { label: 'ice', sheet: true, setup: (p) => twist(p, 'ice') },
  { label: 'mush', sheet: true, setup: (p) => twist(p, 'mush') },
  { label: 'mush-go', setup: (p) => twist(p, 'mush', 42) },
  { label: 'wheel', sheet: true, setup: (p) => twist(p, 'wheel') },
  { label: 'wheel-go', setup: (p) => twist(p, 'wheel', 62) },
  { label: 'cloud', sheet: true, setup: (p) => twist(p, 'cloud') },
  { label: 'candy', sheet: true, setup: (p) => twist(p, 'candy') },
  { label: 'map', sheet: true, setup: toMap },
  { label: 'home', sheet: true, setup: (p) => home(p) },
  { label: 'home-flag', sheet: true, setup: (p) => home(p, { flag: 3, raised: true }) },
  { label: 'home-first', setup: (p) => home(p, { done: 1, wins: 0, stake: 0, flag: 0, leader: '', got: ['hanakazari'], fresh: ['hanakazari'], wear: ['', '', '', '', '', ''], stamps: [], best: 830000 }) },
  { label: 'home-saved', setup: (p) => home(p, { run: { rules: 3, seed: 7, cmds: [], mode: 'free', day: null, leader: 'buu', stake: 1, map: true, force: null, first: false } }) },
  { label: 'book-wear', sheet: true, setup: async (p) => { await home(p); await p.evaluate(() => window.__dbg.book('wear')); } },
  { label: 'book-gifts', sheet: true, setup: async (p) => { await home(p); await p.evaluate(() => window.__dbg.book('gifts')); } },
  { label: 'book-lands', sheet: true, setup: async (p) => { await home(p); await p.evaluate(() => window.__dbg.book('lands')); } },
  { label: 'book-cast', sheet: true, setup: async (p) => { await home(p); await p.evaluate(() => window.__dbg.book('cast')); } },
  { label: 'share', sheet: true, setup: async (p) => { await home(p); await p.evaluate(async () => { const i = new Image(); i.src = await window.__dbg.photo(); i.style.cssText = 'position:absolute;inset:0;margin:auto;width:100%;z-index:60;background:#222'; document.body.append(i); return i.decode(); }); } },
  { label: 'rocks', setup: async (p) => { await p.evaluate(() => window.__dbg.play({ stake: 8, leader: 'pao' })); await step(p, 150); } },
  { label: 'pause-full', sheet: true, setup: async (p) => { await p.evaluate(() => { const d = window.__dbg; d.edit({ done: 9 }); d.jump(5, { map: true, leader: 'buu', stake: 3, seed: 3 }); }); await step(p, 120); await p.locator('.gs-hud .gs-btn').nth(1).tap(); } },
  { label: 'golden', setup: async (p) => { await p.evaluate(() => { window.__dbg.play({ leader: 'usa' }); window.__dbg.gild(1); }); await step(p, 150); } },
  { label: 'golden-pop', setup: async (p) => { await p.evaluate(() => { window.__dbg.play({ leader: 'usa' }); window.__dbg.gild(1); }); await step(p, 150); await best(p, true); await step(p, 74); } },
  { label: 'flag', setup: async (p) => { await p.evaluate(() => window.__dbg.play({ stake: 8, leader: 'pao' })); await until(p, { word: 'はた' }); await step(p, 20); } },
  { label: 'lands-many', setup: async (p) => { await home(p, { wins: 128, lands: { hara: 1240000, sakura: 188820000, umi: 2888820000, yuki: 31500000, okashi: 9100000 } }); await p.evaluate(() => window.__dbg.book('lands')); } },
  { label: 'aim-huge', setup: async (p) => { await p.evaluate(() => { const d = window.__dbg; d.jump(5, { seed: 5 }); d.grant(['pw1', 'pw1', 'p3', 't1', 't2', 'f5', 'f5', 'f3', 'p1', 't4', 'pw0', 'pw2', 'pw3', 'pw4', 'pw5']); }); await step(p, 120); await best(p); await step(p, 20); } },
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
  { label: 'roll', seed: 5, setup: async (p) => { await step(p, 110); await best(p, true); await step(p, 32); } },
  { label: 'chain', seed: 5, sheet: true, setup: async (p) => { await step(p, 110); await best(p, true); await step(p, 100); } },
  { label: 'team', seed: 5, setup: async (p) => { await team(p); await best(p); await step(p, 20); } },
  { label: 'teamwork', seed: 5, sheet: true, setup: async (p) => { await team(p); await best(p, true); await step(p, 104); } },
  { label: 'bloom', seed: 5, sheet: true, setup: async (p) => { await team(p); await best(p, true); await until(p, { word: 'はな ひらけ' }); await step(p, 28); } },
  { label: 'clear', seed: 5, sheet: true, setup: async (p) => { await team(p); await best(p, true); await until(p, { word: 'しま クリア' }); await step(p, 40); } },
  { label: 'gift', seed: 5, setup: async (p) => { await team(p); await p.evaluate(() => window.__dbg.offer(['p2', 't1', 'f2'])); await step(p, 90); } },
  { label: 'gift-pair', seed: 5, sheet: true, setup: async (p) => { await p.evaluate(() => { window.__dbg.grant(['pw3', 'mo1']); window.__dbg.offer(['p3', 'f3', 't2']); }); await step(p, 90); } },
  { label: 'isle2', seed: 5, setup: (p) => jump(p, 2) },
  { label: 'isle3', seed: 5, setup: (p) => jump(p, 3) },
  { label: 'isle4', seed: 5, setup: async (p) => { await jump(p, 4); await best(p, true); await step(p, 75); } },
  { label: 'isle5', seed: 5, setup: async (p) => { await jump(p, 5); await best(p); await step(p, 20); } },
  { label: 'miss', seed: 4, sheet: true, setup: async (p) => { await lose(p); await step(p, 40); } },
  { label: 'comfort', seed: 4, setup: async (p) => { await lose(p, 'でも'); await step(p, 12); } },
  { label: 'king', seed: 5, sheet: true, setup: async (p) => { await jump(p, 6); await act(p, { type: 'aim', slot: 1, cell: 19 }); await step(p, 20); } },
  { label: 'slam', seed: 5, setup: async (p) => { await king(p); await step(p, 72); } },
  { label: 'adding', seed: 5, sheet: true, setup: async (p) => { await king(p); await until(p, { word: '+' }); await step(p, 20); } },
  { label: 'finale', seed: 5, sheet: true, setup: async (p) => { await king(p); await until(p, { word: 'だい ばく' }); await step(p, 26); } },
  { label: 'result', seed: 5, sheet: true, setup: async (p) => { await king(p); await until(p, { phase: 'over' }); await step(p, 50); } },
  { label: 'result-records', sheet: true, setup: (p) => records(p) },
  { label: 'result-top', seed: 5, setup: async (p) => { await king(p); await until(p, { word: 'じこ しんきろく' }); await step(p, 24); } },
  { label: 'farewell', seed: 4, setup: async (p) => { await lose(p, 'でも'); await step(p, 260); await act(p, { type: 'throw', slot: 1, cell: 19 }); await until(p, { word: 'よく がんばった' }); await step(p, 20); } },
  { label: 'lost-records', sheet: true, setup: async (p) => { await lostRun(p, { recs: ['okashi', 'sakura'] }); } },
  { label: 'last-die', seed: 4, sheet: true, setup: async (p) => { await last(p); await step(p, 30); } },
  { label: 'last-aim', seed: 4, setup: async (p) => { await last(p); await step(p, 120); await best(p); await step(p, 20); } },
  { label: 'lost', seed: 4, setup: async (p) => { await lose(p, 'でも'); await step(p, 260); await act(p, { type: 'throw', slot: 1, cell: 19 }); await until(p, { phase: 'over' }); await step(p, 50); } },
  { label: 'paused', seed: 5, setup: async (p) => { await team(p); await p.locator('.gs-hud .gs-btn').nth(1).tap(); } },
];
