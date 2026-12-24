/**
 * bots: players of every kind, for the balance gates (tools/bots/run.mjs) and for
 * `__dbg.bot(name)`. A policy is "hand:draft": how throws are chosen, how gifts are chosen.
 *
 * `playOne` is a pure function of its arguments: the runner spreads games over processes and
 * checks that the split does not change the result.
 */
import { bloomOf, canPlace, CELLS, CFG, contextOf, createRun, GIFT, lv, N, NB, popSpots, rng, simulate, teamIdOf, teamOf, teamCounts } from './core.ts';
import type { Command, Config, RunOptions, RunState, SimResult } from './types.ts';

export type Metrics = Record<string, number>;
type Rand = () => number;
export interface Move {
  slot: number;
  v: number;
  cell: number;
}
type Pick = { slot: number; cell: number };
type Hand = (S: RunState, r: Rand, m: number) => Pick;
type Draft = (S: RunState, r: Rand) => number;
type Key = (x: SimResult, m: Move, S: RunState) => number;

const gauss = (r: Rand): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const openCells = (S: RunState): number[] => {
  const a: number[] = [];
  for (let i = 0; i < N; i++) if (canPlace(S.isl.board[i]!)) a.push(i);
  return a;
};
const nearestOpen = (S: RunState, x: number, y: number): number => {
  let b = 0, bd = 1e12;
  for (const i of openCells(S)) {
    const d = (CELLS[i]!.x - x) ** 2 + (CELLS[i]!.y - y) ** 2;
    if (d < bd) {
      bd = d;
      b = i;
    }
  }
  return b;
};
const dice = (S: RunState): [number, number][] => (S.isl.king ? [[0, S.kingV!]] : S.hand.map((v, i): [number, number] => [i, v]).filter(([i, v]) => S.hand.indexOf(v) === i));
export const look = (S: RunState, cell: number, v: number): SimResult => simulate(S.isl, cell, v, S.isl.king, contextOf(S));

/** Every (die, spot) that pops something: exactly what the page lights. */
export function litMoves(S: RunState): Move[] {
  const out: Move[] = [];
  if (S.isl.king) return openCells(S).map((cell) => ({ slot: 0, v: S.kingV!, cell }));
  for (const [slot, v] of dice(S)) for (const cell of popSpots(S.isl, v, S.gifts, S.leader)) out.push({ slot, v, cell });
  if (!out.length) for (const cell of openCells(S)) out.push({ slot: 0, v: S.hand[0]!, cell });
  return out;
}
const allMoves = (S: RunState): Move[] => dice(S).flatMap(([slot, v]) => openCells(S).map((cell) => ({ slot, v, cell })));

/** What a throw is worth: the total it shows, with a floor for the throws still to come. */
function value(S: RunState, r: SimResult): number {
  const isl = S.isl;
  if (isl.king) return r.chips * bloomOf(r.petals) + r.pops;
  const sum = bloomOf(r.petals), now = (isl.bank + r.chips) * sum, left = isl.throwsLeft - 1 + r.bonusThrow;
  if (now >= isl.goal) return 1e15 + now;
  const per = isl.bank / Math.max(1, isl.thrown) || 40;
  return (isl.bank + r.chips + per * left) * sum + r.pops * 1e-3;
}
function pickBy(S: RunState, moves: Move[], key: Key): Move {
  let pick = moves[0]!, bv = -1e300;
  for (const m of moves) {
    const k = key(look(S, m.cell, m.v), m, S);
    if (k > bv) {
      bv = k;
      pick = m;
    }
  }
  return pick;
}
const best = (S: RunState, moves = allMoves(S)): Move => pickBy(S, moves, (r) => value(S, r));
function noisy(S: RunState, r: Rand, p: Move): Pick {
  const c = CELLS[p.cell]!;
  const x = c.x + gauss(r) * 14, y = c.y + gauss(r) * 14;
  return { slot: p.slot, cell: nearestOpen(S, x, y) };
}
const petalSum = (r: SimResult): number => r.petals.reduce((a, b) => a + b, 0);
const popsOf = (r: SimResult, f: (v: number) => boolean): number => r.waves.reduce((a, w) => a + w.popped.filter((p) => f(p.v)).length, 0);
/** A person tries k of the lit spots, keeps the biggest shown total and lifts with a thumb's error. */
const person = (k: number, key?: Key): Hand => (S, r) => {
  const moves = litMoves(S), seen: Move[] = [];
  for (let n = 0; n < k && moves.length; n++) seen.push(moves.splice(Math.floor(r() * moves.length), 1)[0]!);
  return noisy(S, r, key ? pickBy(S, seen, key) : best(S, seen));
};
const byPops: Key = (x) => x.pops;
const byPetals: Key = (x) => petalSum(x) * 1000 + x.pops;
const byChain: Key = (x) => x.waves.length * 1000 + x.pops;
const byBloom: Key = (x) => x.petals.reduce((a, p) => a * p, 1) * 1000 + x.pops;
const byStar: Key = (x, _m, S) => popsOf(x, (v) => v === S.isl.star) * 1000 + x.pops;

export const HANDS: Record<string, Hand> = {
  random: (S, r) => {
    const slot = Math.floor(r() * 3), open = openCells(S);
    return { slot, cell: open[Math.floor(r() * open.length)]! };
  },
  fixed: (S) => ({ slot: 0, cell: nearestOpen(S, 187, 273) }),
  nearest: (S) => ({ slot: 1, cell: nearestOpen(S, 187, 420) }),
  rhythm: (S, _r, m) => {
    const nb = NB[S.isl.buds[m % S.isl.buds.length]!]!;
    return { slot: m % 3, cell: nb[(m * 2) % nb.length]! };
  },
  flowerside: (S, r) => {
    const p = S.isl.petals;
    let n = 0;
    p.forEach((v, i) => {
      if (v < p[n]!) n = i;
    });
    const nb = NB[S.isl.buds[n]!]!.filter((j) => canPlace(S.isl.board[j]!));
    return { slot: 0, cell: nb[Math.floor(r() * nb.length)]! };
  },
  lit: (S, r) => {
    const m = litMoves(S);
    return m[Math.floor(r() * m.length)]!;
  },
  firstlit: (S) => litMoves(S)[0]!,
  biggest: (S) => pickBy(S, litMoves(S), byPops),
  petals: (S) => pickBy(S, allMoves(S), byPetals),
  bloomchase: (S) => pickBy(S, allMoves(S), byBloom),
  hbloom: person(6, byBloom),
  star: (S) => pickBy(S, litMoves(S), (x) => popsOf(x, (v) => !!(lv(S.gifts, 'pw' + v) || lv(S.gifts, 'mo' + v))) * 1000 + x.pops),
  chain: (S) => pickBy(S, litMoves(S), byChain),
  plan: (S) => best(S),
  two: (S) => {
    const isl = S.isl;
    if (isl.king || isl.throwsLeft <= 1) return best(S);
    const list = litMoves(S).map((m) => {
      const r = look(S, m.cell, m.v);
      return { ...m, r, q: value(S, r) };
    });
    list.sort((a, b) => b.q - a.q);
    if (list[0]!.q >= 1e15) return list[0]!;
    let pick = list[0]!, bv = -1e300;
    for (const o of list.slice(0, 8)) {
      const isl2 = { ...isl, board: o.r.B.slice(), petals: o.r.petals, bank: isl.bank + o.r.chips, thrown: isl.thrown + 1, throwsLeft: isl.throwsLeft - 1 };
      const S2 = { ...S, isl: isl2, hand: S.hand.filter((_, i) => i !== o.slot) };
      let next = -1e300;
      for (const m of allMoves(S2)) next = Math.max(next, value(S2, look(S2, m.cell, m.v)));
      if (next > bv) {
        bv = next;
        pick = o;
      }
    }
    return pick;
  },
  k3: person(3),
  human: person(6),
  k12: person(12),
  hbig: person(6, byPops),
  hpetal: person(6, byPetals),
  hchain: person(6, byChain),
  hstar: person(6, byStar),
  stars: (S) => pickBy(S, litMoves(S), byStar),
};

/** Practice islands with this gift added. */
function rolloutValue(S: RunState, id: string, k: number): number {
  let sum = 0;
  const at = Math.min(S.island, CFG.islands - 1);
  const cfg: Config = { ...(S.cfg ?? CFG), goals: [0, 0, 0, 0, 0], noPrime: true };
  for (let s = 0; s < k; s++) {
    const g = createRun({ seed: 9000 + s * 13 + at, cfg, leader: S.leader });
    g.S.gifts = { ...S.gifts };
    g.S.order = [...S.order, id];
    g.S.phase = 'gift' as RunState['phase'];
    g.S.offer = [id];
    g.cmd({ type: 'gift', i: 0 });
    const n0 = g.S.history.length;
    while (g.S.history.length === n0 && (g.S.phase as string) === 'play') g.cmd({ type: 'throw', ...best(g.S) });
    const h = g.S.history[g.S.history.length - 1]!;
    sum += Math.log(1 + h.bank * h.mult) + (0.15 * (g.S.kingMult - 1)) / 5;
  }
  return sum / k;
}
const PRIOR = ['t5', 'f5', 'f2', 't0', 't4', 'f1', 't2', 't1', 'f0', 't3', 'f3'];
const top = (a: number[]): number => a.indexOf(Math.max(...a));
/** Drafting for one theme: the first of the list that is offered, otherwise any card. */
const themed = (list: (S: RunState) => string[]): Draft => (S, r) => {
  const wish = list(S);
  return top(S.offer.map((id) => (wish.includes(id) ? 100 - wish.indexOf(id) : r())));
};
/** The species this team leans on: the first species gift taken, else the first one offered. */
const leans = (S: RunState): number => {
  const id = S.order.find((o) => GIFT[o]!.sp >= 0) ?? S.offer.find((o) => GIFT[o]!.sp >= 0);
  return id ? GIFT[id]!.sp : 0;
};
export const THEMES: Record<string, (S: RunState) => string[]> = {
  hoshi: (S) => ['pw' + leans(S), 'mo' + leans(S), 'p' + leans(S), 't5', 't4'],
  hana: () => ['f5', 'f2', 'f0', 'f6', 'f1', 'f3', 'p0', 'f4', 'pw0', 'mo0'],
  rensa: () => ['t1', 'p1', 'pw1', 'mo1', 'p5', 't4', 't5'],
  kazoku: () => ['t2', 'p3', 't4', 'pw3', 'mo3', 't5'],
  hayawaza: () => ['t3', 't0', 'p2', 'pw2', 'mo2', 't5', 'f1'],
  ousama: () => ['p4', 'mo4', 'pw4', 't5', 'f2'],
};
export const DRAFTS: Record<string, Draft> = {
  ...Object.fromEntries(Object.entries(THEMES).map(([k, list]) => ['b_' + k, themed(list)])),
  none: () => 0,
  top: () => 0,
  random: (S, r) => Math.floor(r() * S.offer.length),
  fav_t5: (S) => Math.max(0, S.offer.indexOf('t5')),
  fav_f2: (S) => Math.max(0, S.offer.indexOf('f2')),
  fav_t0: (S) => Math.max(0, S.offer.indexOf('t0')),
  hana: (S) => {
    const i = S.offer.findIndex((id) => GIFT[id]!.cat === 'flower');
    return i >= 0 ? i : top(S.offer.map((id) => Math.max(0, ...(GIFT[id]!.name.match(/\d+/g) ?? ['0']).map(Number))));
  },
  match: (S, r) => {
    const { team } = teamOf(S.gifts);
    return top(S.offer.map((id) => (teamIdOf(id) === team ? 6 : 0) + (PRIOR.includes(id) ? 3 - PRIOR.indexOf(id) * 0.2 : 1) + r() * 0.1));
  },
  // the pair habit: complete a pair, else stay with an animal already owned once
  pair: (S, r) => {
    const n = teamCounts(S.gifts);
    return top(S.offer.map((id) => (n[teamIdOf(id)] === 1 ? 6 : 0) + (PRIOR.includes(id) ? 3 - PRIOR.indexOf(id) * 0.2 : 1) + r() * 0.1));
  },
  // the team habit with nothing else: a card of the largest team if one is offered
  animal: (S, r) => {
    const { team } = teamOf(S.gifts);
    return top(S.offer.map((id) => (teamIdOf(id) === team ? 1 : 0) + r() * 0.5));
  },
  think: (S) => top(S.offer.map((id) => rolloutValue(S, id, 4))),
};

/** On the map: the island whose favourite is an animal this team is good at, else the left one. */
const starIsle = (S: RunState): number => Math.max(0, S.map!.findIndex((o) => lv(S.gifts, 'pw' + o.star) || lv(S.gifts, 'mo' + o.star)));

/** The next command of a bot, for the page. */
export function botMove(policy: string, S: RunState, r: Rand, m: number): Command | null {
  const [hand = 'human', draft = 'match'] = policy.split(':');
  if (S.over) return null;
  if (S.phase === 'map') return { type: 'isle', i: starIsle(S) };
  if (S.phase === 'gift') return { type: 'gift', i: (DRAFTS[draft] ?? DRAFTS.match!)(S, r) };
  const p = (HANDS[hand] ?? HANDS.human!)(S, r, m);
  return { type: 'throw', slot: p.slot, cell: p.cell };
}

export interface Played extends Metrics {
  score: number;
}
/**
 * What stands behind the "@" of a policy: "human:think@force=ice,leader=usa,stake=3,map=star,first".
 * map = how the island is chosen: star (where my animal is the favourite), random, or like-<twist>.
 */
function optionsOf(text: string): RunOptions & { pick: string } {
  const o = Object.fromEntries(text.split(',').filter(Boolean).map((p) => p.split('=') as [string, string?]));
  for (const k in o) if (!['force', 'leader', 'stake', 'map', 'first'].includes(k)) throw new Error(`no such option: ${k}`);
  return { force: o.force ?? null, leader: o.leader ?? null, stake: Number(o.stake ?? 0), map: !!o.map, first: 'first' in o, pick: o.map ?? '' };
}
/** One whole run. Metrics are plain numbers; yes/no questions are 0 or 1. */
export function play(whole: string, seed: number): { S: RunState; first: number; throws: number } {
  const [policy = '', options = ''] = whole.split('@'), { pick, ...how } = optionsOf(options);
  const [hand = '', draft = ''] = policy.split(':');
  const H = HANDS[hand], D = DRAFTS[draft];
  if (!H || !D) throw new Error(`no such policy: ${policy}`);
  const g = createRun({ seed, ...how }), S = g.S;
  const r = rng(seed * 31 + hand.length * 977 + draft.length * 131), mr = rng(seed * 101 + 7);
  let m = 0, first = 0;
  while (!S.over && m < 200) {
    if (S.phase === 'gift') {
      g.cmd({ type: 'gift', i: D(S, r) });
      continue;
    }
    if (S.phase === 'map') {
      g.cmd({ type: 'isle', i: pick === 'random' ? (mr() < 0.5 ? 0 : 1) : pick.startsWith('like-') ? Math.max(0, S.map!.findIndex((o) => o.twist === pick.slice(5))) : starIsle(S) });
      continue;
    }
    const p = H(S, r, m);
    const ev = g.cmd({ type: 'throw', slot: p.slot, cell: p.cell });
    if (!ev) throw new Error(`bad throw of ${policy}, seed ${seed}`);
    if (m === 0) for (const e of ev) if (e.t === 'wave') first += e.popped.length;
    m++;
  }
  return { S, first, throws: m };
}

export const policies: string[] = ['human:match', 'human:random', 'human:think', 'plan:think', 'plan:match', 'plan:random', 'lit:random', 'random:random', 'biggest:top', 'hbig:top'];

export function playOne(policy: string, _stage: number, seed: number): Metrics {
  const { S, first, throws } = play(policy, seed);
  const out: Metrics = { score: S.score, win: S.win ? 1 : 0, cleared: S.cleared, first5: first >= 5 ? 1 : 0, throws, kingShare: S.kingScore ? S.kingScore / S.score : 0 };
  for (let i = 1; i <= CFG.islands; i++) {
    out[`clear${i}`] = S.cleared >= i ? 1 : 0;
    const tries = S.history.filter((h) => h.island === i - 1);
    if (i <= 3) out[`first${i}`] = tries[0]?.win ? 1 : 0;
  }
  // every run ends with the King, also a lost one, and he always scores
  out.king = (S.kingScore ?? 0) > 0 ? 1 : 0;
  out.lostKing = S.win ? 0 : (S.kingScore ?? 0);
  // gift g is in the team of a won run: for "no single gift carries the game"
  for (const id in GIFT) out[`won_${id}`] = S.win && lv(S.gifts, id) ? 1 : 0;
  return out;
}
