// @ts-nocheck
// はなころダイス v3 - short-run team builder. Pure and seeded: no DOM, no Date, no Math.random.
// A throw resolves at once; the page plays the returned events at its own pace, so the player never waits.
//
// Island rule: every pop adds てん to the island's bank. Creatures popped next to a flower give it petals.
// Island score = bank x (all petals added up). The moment it reaches the goal the flowers bloom and
// every unthrown die becomes a firework: score x (1 + spare throws).
// The aim preview runs the very same simulate() to the end of the chain, so the shown number is exact.
export const W = 375, H = 549;
export const DX = 54, DY = 47, TOP = 132;
export const ROWS = [6, 5, 6, 5, 6, 5, 6];
export const CELLS = [];
ROWS.forEach((n, r) => { for (let i = 0; i < n; i++) CELLS.push({ x: 187.5 + (i - (n - 1) / 2) * DX, y: TOP + r * DY, r, i }); });
export const N = CELLS.length;
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const NB = CELLS.map((a) => CELLS.map((b, j) => (b !== a && d2(a, b) < 3600 ? j : -1)).filter((j) => j >= 0));
export const KING_AREA = CELLS.map((a) => CELLS.map((b, j) => (d2(a, b) < 116 * 116 ? j : -1)).filter((j) => j >= 0));
export function nearestCell(x, y) {
  let best = 0, bd = 1e12;
  for (let i = 0; i < N; i++) { const d = (CELLS[i].x - x) ** 2 + (CELLS[i].y - y) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}

export const F = 6, EMPTY = -1, FLOWER = -2;
export const SPECIES = ['もも', 'うさ', 'ねこ', 'くま', 'そら', 'ふじ'];
export const BUD_CELLS = [nearestCell(52, TOP + 94), nearestCell(322, TOP + 94), nearestCell(187, TOP + 282), nearestCell(187, TOP)];

export const CFG = {
  open: 5, openBonus: 3, islands: 5, throws: 6, hearts: 1, buds: 3, cap: 9,
  goals: [20000, 40000, 120000, 450000, 1500000],
  base: 10, // てん of one popped creature
  pw: 5, // "この こ の てん 5ばい", per level
  starVal: 8, // the island's favourite species
  moreP: 0.3, // extra draw chance per level of "よくでる"
};

// ---------- gifts ----------
export const GIFTS = [];
const G = (id, name, max, cat, sp = -1) => GIFTS.push({ id, name, max, cat, sp });
for (let s = 0; s < F; s++) G('pw' + s, SPECIES[s] + 'の てん 5ばい', 2, 'power', s);
for (let s = 0; s < F; s++) G('mo' + s, SPECIES[s] + 'が よく でる', 2, 'more', s);
G('p0', 'ももで はなびら', 2, 'self', 0);
G('p1', 'うさの れんさ 10ばい', 2, 'self', 1);
G('p2', 'ねこ 5ひきで +1なげ', 2, 'self', 2);
G('p3', 'くまかぞく ぜんぶ 3ばい', 2, 'self', 3);
G('p4', 'そらで おうさま ぐんぐん', 2, 'self', 4);
G('p5', 'ふじは まわりも ふじ', 1, 'self', 5);
G('f0', 'ちいさな はな +1こ', 1, 'flower');
G('f1', 'はなは 3まいから', 2, 'flower');
G('f2', 'はなびら 2まいずつ', 1, 'flower');
G('f3', 'はなは 20まで', 1, 'flower');
G('f4', 'はなびら もちこし', 1, 'flower');
G('f5', 'はなの そば 4ばい', 2, 'flower');
G('f6', 'はなが すぐ ひらく', 1, 'flower');
G('t0', 'なげる かず +1', 2, 'throw');
G('t1', 'れんさ 3ばい', 2, 'throw');
G('t2', '5こ いじょう 5ばい', 2, 'throw');
G('t3', '1かいめの なげ 8ばい', 2, 'throw');
G('t4', 'なげた こは 3にんぶん', 1, 'throw');
G('t5', 'てん いつも 2ばい', 2, 'throw');
export const GIFT = Object.fromEntries(GIFTS.map((g) => [g.id, g]));

export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const seen = new Uint8Array(N);
export function findGroups(B, thrown = -1, extra = 0) {
  seen.fill(0);
  const out = [];
  for (let s = 0; s < N; s++) {
    if (seen[s] || B[s] < 0) continue;
    const g = [s];
    seen[s] = 1;
    for (let k = 0; k < g.length; k++) for (const j of NB[g[k]]) if (!seen[j] && B[j] === B[s]) { seen[j] = 1; g.push(j); }
    const size = g.length + (extra && g.includes(thrown) ? extra : 0);
    if (size >= 3) { g.size = size; out.push(g); }
  }
  return out;
}

export const lv = (gifts, id) => gifts[id] || 0;
export const capOf = (gifts) => CFG.cap + 11 * lv(gifts, 'f3');
export const bloomOf = (petals) => petals.reduce((a, p) => a + p, 0);
export const openAt = (gifts) => CFG.open - 2 * lv(gifts, 'f6');

// Whole reaction of one throw on a copy of the island. Deterministic, draws no random numbers.
// isl = { board, buds, petals }, ctx = { gifts, first }. The aim preview calls it with the full chain.
export function simulate(isl, cell, v, king, ctx, maxWaves = 14) {
  const gifts = ctx.gifts, B = isl.board.slice(), petals = isl.petals.slice(), cap = capOf(gifts);
  const bumped = [], waves = [];
  if (king) {
    for (const i of KING_AREA[cell]) if (B[i] >= 0 || B[i] === EMPTY) { if (B[i] !== v) bumped.push({ i, from: B[i], to: v }); B[i] = v; }
  } else {
    B[cell] = v;
    for (const j of NB[cell]) { if (B[j] < 0) continue; const to = (B[j] + 1) % F; bumped.push({ i: j, from: B[j], to }); B[j] = to; }
  }
  const after = B.slice();
  let chips = 0, pops = 0, bonusThrow = 0, kingUp = 0, throwMult = 1, didFuji = false, cats = 0, momo = 0;
  const gainOne = (n, k) => { const add = Math.min((n < CFG.buds ? cap : Math.min(cap, 5)) - petals[n], k); if (add > 0) petals[n] += add; return Math.max(0, add); };
  for (let k = 1; k <= maxWaves; k++) {
    const groups = findGroups(B, k === 1 ? cell : -1, lv(gifts, 't4') * 2);
    if (!groups.length) break;
    const popped = [];
    let waveChips = 0;
    for (const g of groups) {
      const sp = B[g[0]];
      let fam = 0;
      for (const i of g) {
        let c = CFG.base * Math.pow(CFG.pw, lv(gifts, 'pw' + sp));
        // every island has its own favourite species: the ones wearing a gold star
        if (sp === isl.star) c *= CFG.starVal;
        if (sp === 1 && k > 1 && lv(gifts, 'p1')) c *= 10 ** lv(gifts, 'p1');
        // an open flower (fed by earlier throws) triples whatever pops beside it
        if (NB[i].some((j) => B[j] === FLOWER && isl.petals[isl.buds.indexOf(j)] >= openAt(gifts))) c *= CFG.openBonus;
        if (lv(gifts, 'f5') && NB[i].some((j) => B[j] === FLOWER)) c *= 4 ** lv(gifts, 'f5');
        fam += c;
        popped.push({ i, v: sp });
      }
      if (g.size >= 5) fam *= 5 ** lv(gifts, 't2');
      waveChips += fam * Math.max(1, Math.floor(g.size / 3));
      if (sp === 3 && g.size >= 4 && lv(gifts, 'p3')) throwMult *= 1 + 2 * lv(gifts, 'p3');
      if (sp === 2) cats += g.length;
      if (sp === 0) momo += g.length;
      if (sp === 4) kingUp += g.length * lv(gifts, 'p4');
    }
    waveChips *= k;
    if (k > 1) waveChips *= 3 ** lv(gifts, 't1');
    const petalUp = [];
    isl.buds.forEach((b, n) => {
      let near = 0;
      for (const p of popped) if (NB[b].includes(p.i)) near++;
      if (near) { const up = gainOne(n, near * (1 + lv(gifts, 'f2'))); if (up) petalUp.push({ n, up, to: petals[n] }); }
    });
    for (const p of popped) B[p.i] = EMPTY;
    const near = new Set();
    for (const p of popped) for (const j of NB[p.i]) near.add(j);
    const wb = [];
    for (const j of near) { if (B[j] < 0) continue; const to = (B[j] + 1) % F; wb.push({ i: j, from: B[j], to }); B[j] = to; }
    if (!didFuji && lv(gifts, 'p5')) {
      const f = popped.find((p) => p.v === 5);
      if (f) { didFuji = true; for (const j of NB[f.i]) if (B[j] >= 0 && B[j] !== 5) { wb.push({ i: j, from: B[j], to: 5 }); B[j] = 5; } }
    }
    chips += waveChips; pops += popped.length;
    waves.push({ k, popped, bumped: wb, chips: waveChips, petalUp, sizes: groups.map((g) => g.size) });
  }
  if (lv(gifts, 'p0') && momo >= 2) {
    const up = Math.floor(momo / 2) * lv(gifts, 'p0');
    for (let u = 0; u < up; u++) { let n = 0; petals.forEach((p, i) => { if (p < petals[n]) n = i; }); gainOne(n, 1); }
  }
  // no throw is wasted: when nothing pops, the smallest flower gets a petal
  let watered = -1;
  if (!pops && !king) { let n = 0; petals.forEach((p, i) => { if (p < petals[n]) n = i; }); if (gainOne(n, 1)) watered = n; }
  if (lv(gifts, 'p2') && cats >= 5) bonusThrow = 1;
  throwMult *= 2 ** lv(gifts, 't5');
  if (ctx.first) throwMult *= 8 ** lv(gifts, 't3');
  chips *= throwMult;
  return { B, after, petals, bumped, waves, chips, pops, bonusThrow, kingUp, throwMult, watered };
}

// the spots where this die would pop something: the page lights them, so nobody has to hunt
export function popSpots(isl, v, gifts) {
  const out = [];
  for (let c = 0; c < N; c++) {
    if (isl.board[c] === FLOWER) continue;
    const B = isl.board.slice();
    B[c] = v;
    for (const j of NB[c]) if (B[j] >= 0) B[j] = (B[j] + 1) % F;
    if (findGroups(B, c, lv(gifts, 't4') * 2).length) out.push(c);
  }
  return out;
}

// draw a species number; "よくでる" tilts it
function draw(rand, gifts) {
  for (let s = 0; s < F; s++) { const l = gifts['mo' + s]; if (l && rand() < CFG.moreP * l) return s; }
  return Math.floor(rand() * F);
}
// refill never hands out a free pop: every chain comes from a throw
function fill(B, cells, rand, gifts) {
  for (const i of cells) {
    let v = draw(rand, gifts);
    for (let k = 0; k < F; k++) { B[i] = (v + k) % F; if (!findGroups(B).some((g) => g.includes(i))) break; }
  }
}

export function createRun({ seed = 1, cfg = CFG } = {}) {
  const starRand = rng(seed * 613 + 29), boardRand = rng(seed * 7919 + 11), handRand = rng(seed * 104729 + 5), giftRand = rng(seed * 15485863 + 3);
  const S = {
    seed, gifts: {}, order: [], island: 0, hearts: cfg.hearts, phase: 'play', isl: null, hand: [], offer: [],
    score: 0, banks: 0, bestBloom: 1, cleared: 0, kingMult: 1, over: false, win: false, throwsUsed: 0, history: [],
  };

  function drawHand() {
    const h = S.hand;
    while (h.length < 3) h.push(draw(handRand, S.gifts));
    for (let k = 0; k < 3; k++) if (h[0] === h[1] && h[1] === h[2]) h[2] = (h[2] + 1 + k) % F;
  }
  function newIsland(king = false) {
    const nb = cfg.buds + lv(S.gifts, 'f0');
    const buds = BUD_CELLS.slice(0, king ? cfg.buds : nb);
    const board = new Array(N).fill(EMPTY);
    for (const b of buds) board[b] = FLOWER;
    fill(board, [...Array(N).keys()].filter((i) => board[i] !== FLOWER), boardRand, S.gifts);
    const start = 1 + 2 * lv(S.gifts, 'f1');
    const keep = lv(S.gifts, 'f4') && S.isl ? S.isl.petals : [];
    const petals = buds.map((_, i) => Math.min(i < cfg.buds ? capOf(S.gifts) : 5, Math.max(start, Math.ceil((keep[i] || 0) * 0.6))));
    const star = king ? -1 : (Math.floor(starRand() * F) + S.island) % F;
    S.isl = { board, buds, petals, star, bank: 0, throwsLeft: king ? 1 : cfg.throws + lv(S.gifts, 't0'), thrown: 0, extra: 0, king, goal: king ? 0 : cfg.goals[S.island] };
    S.hand = []; drawHand();
    if (king) S.kingV = draw(handRand, S.gifts);
    S.phase = king ? 'king' : 'play';
    prime();
  }
  // the very first throw of a run always pops something big, wherever it lands
  function prime() {
    if (cfg.noPrime || S.island !== 0 || S.throwsUsed || S.isl.king) return;
    const isl = S.isl, values = [...new Set(S.hand)];
    const score = () => { let ok = 0; for (const v of values) for (let c = 0; c < N; c++) if (isl.board[c] !== FLOWER) ok += Math.min(5, simulate(isl, c, v, false, S).pops); return ok; };
    const goal = values.length * 5 * (N - isl.buds.length) * 0.97;
    let cur = score();
    for (let it = 0; it < 400 && cur < goal; it++) {
      const i = Math.floor(boardRand() * N);
      const old = isl.board[i];
      if (old === FLOWER) continue;
      isl.board[i] = (old + 1 + Math.floor(boardRand() * (F - 1))) % F;
      if (findGroups(isl.board).length) { isl.board[i] = old; continue; }
      const s = score();
      if (s >= cur) cur = s; else isl.board[i] = old;
    }
  }

  function makeOffer() {
    const open = GIFTS.filter((g) => lv(S.gifts, g.id) < g.max);
    const take = (list) => list.splice(Math.floor(giftRand() * list.length), 1)[0];
    const mine = new Set(S.order.map((id) => GIFT[id].sp).filter((s) => s >= 0));
    const out = [];
    // one card is a partner of something already owned, so that teams can form
    const partner = open.filter((g) => (g.sp >= 0 && mine.has(g.sp)) || S.order.some((id) => GIFT[id].cat === g.cat && g.sp < 0));
    if (partner.length) out.push(take(partner).id);
    const rest = open.filter((g) => !out.includes(g.id));
    while (out.length < 3 && rest.length) {
      const g = take(rest);
      if (out.some((id) => GIFT[id].cat === g.cat) && rest.length > 3) continue;
      out.push(g.id);
    }
    return out;
  }

  // returns a list of events for the page; bots ignore it
  function cmd(c) {
    if (S.over) return null;
    const ev = [];
    if (c.type === 'gift') {
      if (S.phase !== 'gift') return null;
      const id = S.offer[c.i];
      if (!id) return null;
      S.gifts[id] = lv(S.gifts, id) + 1;
      S.order.push(id);
      S.offer = [];
      if (S.island >= cfg.islands) { newIsland(true); ev.push({ t: 'island', king: true }); }
      else { newIsland(); ev.push({ t: 'island', n: S.island }); }
      return ev;
    }
    if (c.type !== 'throw' || (S.phase !== 'play' && S.phase !== 'king')) return null;
    const isl = S.isl, king = isl.king;
    const slot = c.slot | 0, v = king ? S.kingV : S.hand[slot];
    if (!(c.cell >= 0 && c.cell < N) || isl.board[c.cell] === FLOWER || v === undefined) return null;
    const r = simulate(isl, c.cell, v, king, { gifts: S.gifts, first: isl.thrown === 0 });
    S.throwsUsed++;
    isl.thrown++;
    isl.throwsLeft--;
    S.kingMult += r.kingUp;
    ev.push({ t: 'throw', cell: c.cell, v, king, slot, bumped: r.bumped, after: r.after });
    for (const w of r.waves) ev.push({ t: 'wave', ...w });
    isl.board = r.B; isl.petals = r.petals; isl.bank += r.chips;
    ev.push({ t: 'result', chips: r.chips, pops: r.pops, mult: r.throwMult, waves: r.waves.length, bank: isl.bank, petals: r.petals.slice(), watered: r.watered });
    if (r.bonusThrow && isl.extra < lv(S.gifts, 'p2') && !king) { isl.extra++; isl.throwsLeft++; ev.push({ t: 'bonus' }); }
    if (king) return finishKing(ev);
    const holes = [];
    for (let i = 0; i < N; i++) if (isl.board[i] === EMPTY) holes.push(i);
    fill(isl.board, holes, boardRand, S.gifts);
    ev.push({ t: 'refill', cells: holes, board: isl.board.slice() });
    if (!king) { S.hand[slot] = draw(handRand, S.gifts); drawHand(); }
    if (isl.throwsLeft <= 0 || isl.bank * bloomOf(isl.petals) >= isl.goal) bloom(ev);
    return ev;
  }

  function bloom(ev) {
    const isl = S.isl;
    const mult = bloomOf(isl.petals), reached = isl.bank * mult, win = reached >= isl.goal;
    const spare = win ? isl.throwsLeft : 0, total = reached * (1 + spare);
    S.history.push({ island: S.island, total, reached, bank: isl.bank, mult, spare, thrown: isl.thrown, win });
    ev.push({ t: 'bloom', petals: isl.petals.slice(), bank: isl.bank, mult, spare, reached, total, goal: isl.goal, win });
    if (win) {
      S.score += total; S.banks += isl.bank; S.bestBloom = Math.max(S.bestBloom, mult); S.cleared++; S.island++;
      S.offer = makeOffer(); S.phase = 'gift';
      ev.push({ t: 'offer', offer: S.offer.slice() });
    } else if (S.hearts > 0) {
      S.hearts--; newIsland(); ev.push({ t: 'retry', hearts: S.hearts, short: isl.goal - total });
    } else {
      S.score += total; S.over = true; S.phase = 'over';
      ev.push({ t: 'over', win: false, score: S.score, short: isl.goal - total, goal: isl.goal, total });
    }
  }

  // the King: everything the run built, all at once
  function finishKing(ev) {
    const isl = S.isl;
    const mult = 1 + S.cleared + (S.kingMult - 1);
    const base = isl.bank + S.banks, bl = Math.max(S.bestBloom, bloomOf(isl.petals));
    const total = base * bl * mult;
    S.score += total; S.over = true; S.win = true; S.phase = 'over'; S.kingScore = total;
    ev.push({ t: 'king', base, bloom: bl, mult, total });
    ev.push({ t: 'over', win: true, score: S.score });
    return ev;
  }

  newIsland();
  return { S, cmd, cfg };
}
