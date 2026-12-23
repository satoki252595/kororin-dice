// Bots. usage: node bots.mjs seeds hand:draft[,hand:draft...] [seedFrom]
// hand  = how throws are chosen.  draft = how gifts are chosen.
import { createRun, simulate, popSpots, rng, bloomOf, CELLS, NB, N, FLOWER, F, GIFTS, GIFT, CFG, lv } from './core.mjs';

const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const openCells = (isl) => { const a = []; for (let i = 0; i < N; i++) if (isl.board[i] !== FLOWER) a.push(i); return a; };
const nearestOpen = (isl, x, y) => {
  let b = 0, bd = 1e12;
  for (const i of openCells(isl)) { const d = (CELLS[i].x - x) ** 2 + (CELLS[i].y - y) ** 2; if (d < bd) { bd = d; b = i; } }
  return b;
};

const dice = (S) => (S.isl.king ? [[0, S.kingV]] : S.hand.map((v, i) => [i, v]).filter(([i, v]) => S.hand.indexOf(v) === i));
export const sim = (S, cell, v) => simulate(S.isl, cell, v, S.isl.king, { gifts: S.gifts, first: S.isl.thrown === 0 });
// every (die, spot) that pops something; the page lights exactly these
export function litMoves(S) {
  const out = [];
  if (S.isl.king) return openCells(S.isl).map((cell) => ({ slot: 0, v: S.kingV, cell }));
  for (const [slot, v] of dice(S)) for (const cell of popSpots(S.isl, v, S.gifts)) out.push({ slot, v, cell });
  if (!out.length) for (const cell of openCells(S.isl)) out.push({ slot: 0, v: S.hand[0], cell });
  return out;
}
// what a throw is worth: the island total it shows, with a floor for the throws still to come
function value(S, r) {
  const isl = S.isl;
  if (isl.king) return r.chips * bloomOf(r.petals) + r.pops;
  const sum = bloomOf(r.petals), now = (isl.bank + r.chips) * sum, left = isl.throwsLeft - 1 + r.bonusThrow;
  if (now >= isl.goal) return 1e15 + now;
  const per = isl.bank / Math.max(1, isl.thrown) || 40;
  return (isl.bank + r.chips + per * left) * sum + r.pops * 1e-3;
}
function pickBy(S, moves, key) {
  let pick = null, bv = -1e300;
  for (const m of moves) { const k = key(sim(S, m.cell, m.v), m); if (k > bv) { bv = k; pick = m; } }
  return pick;
}
const allMoves = (S) => { const out = []; for (const [slot, v] of dice(S)) for (const cell of openCells(S.isl)) out.push({ slot, v, cell }); return out; };
const best = (S, moves = allMoves(S)) => pickBy(S, moves, (r) => value(S, r));
function noisy(S, r, p) {
  const c = CELLS[p.cell];
  return { slot: p.slot, cell: nearestOpen(S.isl, c.x + gauss(r) * 14, c.y + gauss(r) * 14) };
}
const petalSum = (r) => r.petals.reduce((a, b) => a + b, 0);
const starred = (S, r) => r.waves.reduce((a, w) => a + w.popped.filter((p) => lv(S.gifts, 'pw' + p.v) || lv(S.gifts, 'mo' + p.v)).length, 0);
// a person: finger can try k of the lit spots in 0.7 s, keeps the biggest shown total, lifts with thumb error
const person = (k, key) => (S, r) => {
  const moves = litMoves(S), seen = [];
  for (let n = 0; n < k && moves.length; n++) seen.push(moves.splice(Math.floor(r() * moves.length), 1)[0]);
  return noisy(S, r, key ? pickBy(S, seen, (x, m) => key(x, m, S)) : best(S, seen));
};

export const HANDS = {
  random: (S, r) => ({ slot: Math.floor(r() * 3), cell: openCells(S.isl)[Math.floor(r() * openCells(S.isl).length)] }),
  fixed: (S) => ({ slot: 0, cell: nearestOpen(S.isl, 187, 273) }),
  nearest: (S) => ({ slot: 1, cell: nearestOpen(S.isl, 187, 420) }),
  rhythm: (S, r, m) => { const b = S.isl.buds[m % S.isl.buds.length]; return { slot: m % 3, cell: NB[b][(m * 2) % NB[b].length] }; },
  // blind to numbers: beside the smallest flower
  flowerside: (S, r) => { const p = S.isl.petals; let n = 0; p.forEach((v, i) => { if (v < p[n]) n = i; }); const nb = NB[S.isl.buds[n]].filter((j) => S.isl.board[j] !== FLOWER); return { slot: 0, cell: nb[Math.floor(r() * nb.length)] }; },
  // lazy habits (they look at everything, but only at one thing)
  lit: (S, r) => { const m = litMoves(S); return m[Math.floor(r() * m.length)]; },
  firstlit: (S) => litMoves(S)[0],
  biggest: (S) => pickBy(S, litMoves(S), (x) => x.pops),
  petals: (S) => pickBy(S, allMoves(S), (x) => petalSum(x) * 1000 + x.pops),
  star: (S) => pickBy(S, litMoves(S), (x) => starred(S, x) * 1000 + x.pops),
  chain: (S) => pickBy(S, litMoves(S), (x) => x.waves.length * 1000 + x.pops),
  // thoughtful: reads the exact total everywhere
  plan: (S) => best(S),
  // the tester's best habit: watch only the flowers (their product favours the smallest), take flower cards
  bloomchase: (S) => pickBy(S, allMoves(S), (x) => x.petals.reduce((a, p) => a * p, 1) * 1000 + x.pops),
  hbloom: person(6, (x) => x.petals.reduce((a, p) => a * p, 1) * 1000 + x.pops),
  // two throws ahead: can a throw set up the next one?
  two: (S) => {
    const isl = S.isl;
    if (isl.king || isl.throwsLeft <= 1) return best(S);
    const list = litMoves(S).map((m) => { const r = sim(S, m.cell, m.v); return { ...m, r, q: value(S, r) }; });
    list.sort((a, b) => b.q - a.q);
    if (list[0].q >= 1e15) return list[0];
    let pick = list[0], bv = -1e300;
    for (const o of list.slice(0, 8)) {
      const isl2 = { ...isl, board: o.r.B.slice(), petals: o.r.petals, bank: isl.bank + o.r.chips, thrown: isl.thrown + 1, throwsLeft: isl.throwsLeft - 1 };
      const S2 = { ...S, isl: isl2, hand: S.hand.filter((_, i) => i !== o.slot) };
      let next = -1e300;
      for (const m of allMoves(S2)) next = Math.max(next, value(S2, sim(S2, m.cell, m.v)));
      if (next > bv) { bv = next; pick = o; }
    }
    return pick;
  },
  k3: person(3), human: person(6), k12: person(12),
  // the same lazy habits with a person's limits (6 spots, thumb error)
  hbig: person(6, (x) => x.pops), hpetal: person(6, (x) => petalSum(x) * 1000 + x.pops), hchain: person(6, (x) => x.waves.length * 1000 + x.pops),
  hstar: person(6, (x, m, S) => x.waves.reduce((a, w) => a + w.popped.filter((p) => p.v === S.isl.star).length, 0) * 1000 + x.pops),
  stars: (S) => pickBy(S, litMoves(S), (x) => x.waves.reduce((a, w) => a + w.popped.filter((p) => p.v === S.isl.star).length, 0) * 1000 + x.pops),
};

// ----- drafting -----
function rolloutValue(S, id, k) {
  // play a few practice islands with this gift added, using quick first-wave throws
  let sum = 0;
  const at = Math.min(S.island, CFG.islands - 1);
  for (let s = 0; s < k; s++) {
    const g = createRun({ seed: 9000 + s * 13 + at, cfg: { ...CFG, goals: [0, 0, 0, 0, 0], noPrime: true } });
    g.S.gifts = { ...S.gifts, [id]: lv(S.gifts, id) + 1 };
    g.S.order = [...S.order, id];
    // rebuild an island that already knows the gifts
    g.S.phase = 'gift'; g.S.offer = [id]; g.S.gifts[id]--; if (!g.S.gifts[id]) delete g.S.gifts[id];
    g.cmd({ type: 'gift', i: 0 });
    const n0 = g.S.history.length;
    while (g.S.history.length === n0 && g.S.phase === 'play') g.cmd({ type: 'throw', ...best(g.S) });
    const h = g.S.history[g.S.history.length - 1];
    sum += Math.log(1 + h.bank * h.mult) + 0.15 * (g.S.kingMult - 1) / 5;
  }
  return sum / k;
}
const PRIOR = ['t5', 'f5', 'f2', 't0', 't4', 'f1', 't2', 't1', 'f0', 't3', 'f3'];
export const DRAFTS = {
  none: () => 0,
  random: (S, r) => Math.floor(r() * S.offer.length),
  // always the same favourite, else the first card
  fav_t5: (S) => Math.max(0, S.offer.indexOf('t5')),
  fav_f2: (S) => Math.max(0, S.offer.indexOf('f2')),
  fav_t0: (S) => Math.max(0, S.offer.indexOf('t0')),
  top: () => 0,
  // lazy drafting: a flower card if any, else the biggest number on a card
  hana: (S) => { const i = S.offer.findIndex((id) => GIFT[id].cat === 'flower'); if (i >= 0) return i; const sc = S.offer.map((id) => Math.max(0, ...(GIFT[id].name.match(/\d+/g) || ['0']).map(Number))); return sc.indexOf(Math.max(...sc)); },
  // what a person does: stack what matches the team
  match: (S, r) => {
    const sp = new Set(S.order.map((id) => GIFT[id].sp).filter((s) => s >= 0));
    const sc = S.offer.map((id) => { const g = GIFT[id]; return (g.sp >= 0 && sp.has(g.sp) ? 6 : 0) + (PRIOR.includes(id) ? 3 - PRIOR.indexOf(id) * 0.2 : 1) + r() * 0.1; });
    return sc.indexOf(Math.max(...sc));
  },
  think: (S) => { const sc = S.offer.map((id) => rolloutValue(S, id, 4)); return sc.indexOf(Math.max(...sc)); },
};

export function play(seed, hand, draft, cfg = CFG) {
  const g = createRun({ seed, cfg });
  const S = g.S;
  const r = rng(seed * 31 + hand.length * 977 + draft.length * 131);
  let m = 0, first = null, decisions = 0;
  while (!S.over && m < 200) {
    if (S.phase === 'gift') { g.cmd({ type: 'gift', i: DRAFTS[draft](S, r) }); decisions++; continue; }
    const ev = g.cmd({ type: 'throw', ...HANDS[hand](S, r, m) });
    if (!ev) throw new Error('bad throw ' + hand);
    if (m === 0) first = ev.filter((e) => e.t === 'wave').reduce((a, e) => a + e.popped.length, 0);
    m++;
  }
  return { seed, score: S.score, win: S.win, cleared: S.cleared, order: S.order, first, throws: m, king: S.kingScore || 0, history: S.history };
}

export const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const pct = (rows, f) => Math.round((100 * rows.filter(f).length) / rows.length);

if (typeof process !== 'undefined' && process.argv[1].endsWith('bots.mjs')) {
  const seeds = +(process.argv[2] || 50), from = +(process.argv[4] || 1);
  for (const pair of (process.argv[3] || 'plan:think').split(',')) {
    const [hand, draft] = pair.split(':');
    const rows = [];
    for (let s = from; s < from + seeds; s++) rows.push(play(s, hand, draft));
    const isl = [0, 1, 2, 3, 4].map((i) => { const t = rows.flatMap((r) => r.history.filter((h) => h.island === i).map((h) => h.total)); return t.length ? Math.round(med(t)) : 0; });
    const clr = [1, 2, 3, 4, 5].map((i) => pct(rows, (r) => r.cleared >= i));
    const wins = rows.filter((r) => r.win);
    const inWin = {};
    for (const w of wins) for (const id of new Set(w.order)) inWin[id] = (inWin[id] || 0) + 1;
    const top = Object.entries(inWin).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, n]) => id + ':' + Math.round((100 * n) / wins.length) + '%');
    const tried = [0, 1, 2, 3, 4].map((i) => { const t = rows.map((r) => r.history.find((h) => h.island === i)).filter(Boolean); return t.length ? Math.round((100 * t.filter((h) => h.win).length) / t.length) : 0; });
    const used = [0, 1, 2, 3, 4].map((i) => { const t = rows.flatMap((r) => r.history.filter((h) => h.island === i && h.win).map((h) => h.thrown)); return t.length ? med(t) : 0; });
    const kshare = wins.length ? Math.round(100 * med(wins.map((r) => r.king / r.score))) : 0;
    console.log(JSON.stringify({ pair, n: seeds, firstTry: tried, throwsToWin: used, kingShare: kshare, score: Math.round(med(rows.map((r) => r.score))), win: pct(rows, (r) => r.win), clearedAtLeast: clr, islandMed: isl, kingMed: wins.length ? Math.round(med(wins.map((r) => r.king))) : 0, pop5first: pct(rows, (r) => r.first >= 5), throws: med(rows.map((r) => r.throws)), top }));
  }
}
