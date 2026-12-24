/**
 * The rules. Pure and seeded: no DOM, no clock, no unseeded randomness. A throw resolves at once;
 * the page plays the returned events at its own pace, so the player never waits.
 *
 * Island rule: every pop adds てん to the island's bank; creatures popped next to a flower give it
 * petals. Island score = bank x (all petals added up). The moment it reaches the goal the flowers
 * bloom and every unthrown die becomes a firework: score x (1 + spare throws).
 * The aim preview runs the very same `simulate()` to the end of the chain: what it shows is exact.
 *
 * Ported from the design core (tests/design/core.mjs). `DESIGN` holds the numbers of the brief and
 * plays identically to it (tests/parity.test.ts); `CFG` holds the numbers of this game.
 */
import { rng } from './random.ts';
import type { Bump, Cell, Command, Config, GameEvent, GiftDef, Gifts, Group, Island, MapChoice, Run, RunOptions, RunState, SimContext, SimResult, Wave } from './types.ts';

import { LEADERS, STAKES, TWISTS } from './ext-data.ts';
import type { TwistId } from './ext-data.ts';

export { rng };
export { LEADERS, STAKES, TWISTS };
export type { GiftDef } from './types.ts';

// ---------------------------------------------------------------- the board

const DX = 54, DY = 47, TOP = 132;
export const ROWS = [6, 5, 6, 5, 6, 5, 6];
export const CELLS: Cell[] = [];
ROWS.forEach((n, r) => {
  for (let i = 0; i < n; i++) CELLS.push({ x: 187.5 + (i - (n - 1) / 2) * DX, y: TOP + r * DY, r, i });
});
export const N = CELLS.length;
const d2 = (a: Cell, b: Cell): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const within = (radius: number): number[][] => CELLS.map((a) => CELLS.map((b, j) => (d2(a, b) < radius * radius ? j : -1)).filter((j) => j >= 0));
/** The up to six neighbours of every cell. */
export const NB: number[][] = within(60).map((list, i) => list.filter((j) => j !== i));
/** What the King turns into his kind: up to 19 cells, or 7 when he comes to console a lost run. */
export const KING_AREA: number[][] = within(116);
export const KING_SMALL: number[][] = within(60);
export function nearestCell(x: number, y: number): number {
  let best = 0, bd = 1e12;
  for (let i = 0; i < N; i++) {
    const d = (CELLS[i]!.x - x) ** 2 + (CELLS[i]!.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Number of species; the two special cell values. */
export const F = 6, EMPTY = -1, FLOWER = -2;
/** Blocked cells: they never hold a creature and never turn. */
export const ROCK = -3, MUSH = -4, WHEEL = -5;
export const canPlace = (v: number): boolean => v >= EMPTY;
export const SPECIES = ['ぴよ', 'うさ', 'にゃん', 'ぶう', 'ぱお', 'りゅう'];
/** Left, right, bottom, and the extra one at the top. */
export const BUD_CELLS = [nearestCell(52, TOP + 94), nearestCell(322, TOP + 94), nearestCell(187, TOP + 282), nearestCell(187, TOP)];

/**
 * Which rules these are. Raise it with every change in src/sim that changes a run: a saved run is
 * its seed and its commands, and played by other rules it would be another run.
 */
export const RULES = 4;

/** The neighbours of a cell in clockwise order (for the pinwheel). */
export const RING: number[][] = CELLS.map((c, i) => NB[i]!.slice().sort((a, b) => Math.atan2(CELLS[a]!.y - c.y, CELLS[a]!.x - c.x) - Math.atan2(CELLS[b]!.y - c.y, CELLS[b]!.x - c.x)));
export const ROW_CELLS: number[][] = ROWS.map((_, r) => CELLS.map((c, i) => (c.r === r ? i : -1)).filter((i) => i >= 0));

/** The stake ladder as config: rows 0..n-1 of STAKES on top of `cfg`. */
export function stakeCfg(cfg: Config, n: number): Config {
  let out: Config = cfg;
  for (const [i, { set }] of STAKES.slice(0, n).entries()) {
    const { goalMul: step, ...rest } = set, goalMul = i ? step : (cfg.stakeStep ?? step);
    out = { ...out, ...rest };
    if (goalMul) out = { ...out, goals: out.goals.map((g) => Math.round((g * goalMul) / 100) * 100) };
  }
  return out;
}

// ---------------------------------------------------------------- the numbers

/** Exactly the brief. */
export const DESIGN: Config = {
  open: 5, openBonus: 3, islands: 5, throws: 6, hearts: 1, buds: 3, cap: 9,
  goals: [20000, 40000, 120000, 450000, 1500000],
  base: 10, pw: 5, starVal: 8, moreP: 0.3,
  chain: 3, family: 5, first: 8, always: 2, usaChain: 10, hug: 2, near: 4, piyoPer: 2, cats: 5, catDice: 1, more: 1,
  bigCap: 11, smallCap: 5, keep: 0.6, crown: 0, team: 1, mixOffer: false, kingForAll: false,
};
/** The game. What differs from the brief, and why, is in the report of the round. */
export const CFG: Config = {
  ...DESIGN, kingForAll: true, mixOffer: true,
  goals: [31000, 55000, 400000, 1230000, 5850000], last: 5, pairs: true,
  team: 2, pw: 4, near: 5, smallCap: 9, crown: 0.06, cats: 4, catDice: 3, more: 2, first: 12,
};
/** Rules of older releases that a saved run can still be finished by. */
export const OLD_RULES: Record<number, Config> = {
  3: { ...CFG, last: 1, goals: [20000, 40000, 250000, 750000, 3600000], stakeStep: 1.1 },
};
/** Goal of island 1 in the very first run of a player: nobody loses their first island. */
export const FIRST_GOAL = 10000;

// ---------------------------------------------------------------- gifts

/** Names are the texts on the cards; numbers in them come from CFG, so a card cannot lie. */
export const GIFTS: GiftDef[] = [];
const G = (id: string, name: string, max: number, cat: GiftDef['cat'], sp = -1): void => void GIFTS.push({ id, name, max, cat, sp });
for (let s = 0; s < F; s++) G(`pw${s}`, `${SPECIES[s]}の てん ${CFG.pw}ばい`, 2, 'power', s);
for (let s = 0; s < F; s++) G(`mo${s}`, `${SPECIES[s]}が よく でる`, 2, 'more', s);
G('p0', 'ぴよで はなびら', 2, 'self', 0);
G('p1', `うさの れんさ ${CFG.usaChain}ばい`, 2, 'self', 1);
G('p2', `にゃん ${CFG.cats}ひきで +1なげ`, 2, 'self', 2);
G('p3', `ぶうかぞく ぜんぶ ${1 + CFG.hug}ばい`, 2, 'self', 3);
G('p4', 'ぱおで おうさま ぐんぐん', 2, 'self', 4);
G('p5', 'りゅうは まわりも りゅう', 1, 'self', 5);
G('f0', 'ちいさな はな +1こ', 1, 'flower');
G('f1', 'はなは 3まいから', 2, 'flower');
G('f2', 'はなびら 2まいずつ', 1, 'flower');
G('f3', `はなは ${CFG.cap + CFG.bigCap}まで`, 1, 'flower');
G('f4', 'はなびら もちこし', 1, 'flower');
G('f5', `はなの そば ${CFG.near}ばい`, 2, 'flower');
G('f6', 'はなが すぐ ひらく', 1, 'flower');
G('t0', `なげる かず +${CFG.more}`, 2, 'throw');
G('t1', `れんさ ${CFG.chain}ばい`, 2, 'throw');
G('t2', `5こ いじょう ${CFG.family}ばい`, 2, 'throw');
G('t3', `1かいめの なげ ${CFG.first}ばい`, 2, 'throw');
G('t4', 'なげた こは 3びきぶん', 1, 'throw');
G('t5', `てん いつも ${CFG.always}ばい`, 2, 'throw');
export const GIFT: Record<string, GiftDef> = Object.fromEntries(GIFTS.map((g) => [g.id, g]));

/**
 * Every card belongs to one animal, and every animal is a way to play: ぴよ flowers, うさ chains,
 * にゃん throws, ぶう families, ぱお the King, りゅう the big change.
 */
const STYLE: Record<string, number> = { t1: 1, t0: 2, t3: 2, t2: 3, t4: 3, t5: 5 };
export const teamIdOf = (id: string): number => {
  const g = GIFT[id]!;
  return g.sp >= 0 ? g.sp : g.cat === 'flower' ? 0 : STYLE[id]!;
};
/** The largest team among the gifts: whose it is (-1 = none) and how many cards. */
export function teamOf(gifts: Gifts): { team: number; size: number } {
  const n = new Array<number>(F).fill(0);
  for (const id in gifts) n[teamIdOf(id)]! += gifts[id]!;
  const size = Math.max(...n);
  return { team: size ? n.indexOf(size) : -1, size };
}
/** Cards per animal. */
export function teamCounts(gifts: Gifts): number[] {
  const n = new Array<number>(F).fill(0);
  for (const id in gifts) n[teamIdOf(id)]! += gifts[id]!;
  return n;
}
/** `pairs`: every animal with two or more cards doubles once; a third card of it adds nothing. */
export const teamMult = (gifts: Gifts, cfg: Config = CFG): number => {
  if (cfg.team === 1) return 1;
  if (cfg.pairs) return cfg.team ** teamCounts(gifts).filter((k) => k >= 2).length;
  return cfg.team ** Math.max(0, teamOf(gifts).size - 1);
};

export const lv = (gifts: Gifts, id: string): number => gifts[id] ?? 0;
export const capOf = (gifts: Gifts, cfg: Config = CFG): number => cfg.cap + cfg.bigCap * lv(gifts, 'f3');
export const bloomOf = (petals: readonly number[]): number => petals.reduce((a, p) => a + p, 0);
/** Petals a flower needs to open. */
export const openAt = (gifts: Gifts, cfg: Config = CFG): number => cfg.open - 2 * lv(gifts, 'f6');

// ---------------------------------------------------------------- families under the new rules

export interface Rules { wild?: readonly number[] | null; leader?: string | null }
/** `findGroups`, with candy plates (wild) and the ぱお leader (a ぱお counts twice). */
export function groupsFor(B: readonly number[], thrown: number, extra: number, rules: Rules): Group[] {
  const twice = rules.leader === 'pao' ? LEADERS.pao!.k : 1;
  const wild = rules.wild ?? null;
  if (!wild && twice === 1) return findGroups(B, thrown, extra);
  const out: Group[] = [];
  for (let sp = 0; sp < 6; sp++) {
    const done = new Set<number>();
    for (let s = 0; s < N; s++) {
      if (done.has(s) || B[s] !== sp) continue;
      const g = [s] as unknown as Group;
      done.add(s);
      for (let k = 0; k < g.length; k++) {
        for (const j of NB[g[k]!]!) {
          if (!done.has(j) && (B[j] === sp || (wild !== null && B[j]! >= 0 && wild.includes(j)))) {
            done.add(j);
            g.push(j);
          }
        }
      }
      const size = g.length * (sp === 4 ? twice : 1) + (extra && g.includes(thrown) ? extra : 0);
      if (size >= 3) {
        g.size = size;
        g.sp = sp;
        out.push(g);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- one throw

const seen = new Uint8Array(N);
export function findGroups(B: readonly number[], thrown = -1, extra = 0): Group[] {
  seen.fill(0);
  const out: Group[] = [];
  for (let s = 0; s < N; s++) {
    if (seen[s] || B[s]! < 0) continue;
    const g = [s] as unknown as Group;
    seen[s] = 1;
    for (let k = 0; k < g.length; k++) {
      for (const j of NB[g[k]!]!) {
        if (!seen[j] && B[j] === B[s]) {
          seen[j] = 1;
          g.push(j);
        }
      }
    }
    const size = g.length + (extra && g.includes(thrown) ? extra : 0);
    if (size >= 3) {
      g.size = size;
      out.push(g);
    }
  }
  return out;
}

const smallest = (petals: readonly number[]): number => {
  let n = 0;
  petals.forEach((p, i) => {
    if (p < petals[n]!) n = i;
  });
  return n;
};

/**
 * The whole reaction of one throw on a copy of the island. Deterministic, draws no random
 * numbers; the aim preview calls it too.
 */
export function simulate(isl: Pick<Island, 'board' | 'buds' | 'petals' | 'star'> & { small?: boolean; twist?: Island['twist'] }, cell: number, v: number, king: boolean, ctx: SimContext, maxWaves = 14): SimResult {
  const { gifts, cfg = CFG } = ctx;
  const B = isl.board.slice(), petals = isl.petals.slice(), cap = capOf(gifts, cfg), open = openAt(gifts, cfg);
  const bumped: Bump[] = [], waves: Wave[] = [];
  const tw = king ? null : (isl.twist ?? null);
  const leader = ctx.leader ?? null;
  const lead = leader ? LEADERS[leader]! : null;
  const ice = tw?.id === 'ice' ? tw.cells : null;
  const rules: Rules = { wild: null, leader };
  // a die that lands on a candy plate is every colour for its first wave
  const rainbow: Rules = { wild: tw?.id === 'candy' && tw.cells.includes(cell) ? [cell] : null, leader };
  const turn = (j: number, by: number, list: Bump[]): void => {
    if (B[j]! < 0 || (ice && ice.includes(j))) return;
    const to = (B[j]! + by) % F;
    list.push({ i: j, from: B[j]!, to });
    B[j] = to;
  };
  const bounced: number[] = [];
  let twist = tw, move: SimResult['move'] = null, watering: number[] = [];
  if (king) {
    for (const i of (isl.small ? KING_SMALL : KING_AREA)[cell]!) {
      if (B[i]! >= 0 || B[i] === EMPTY) {
        if (B[i] !== v) bumped.push({ i, from: B[i]!, to: v });
        B[i] = v;
      }
    }
  } else {
    B[cell] = v;
    const by = leader === 'ryu' && v === 5 ? lead!.k : 1;
    for (const j of NB[cell]!) turn(j, by, bumped);
    if (tw?.id === 'mush') {
      for (const m of tw.cells) {
        if (!NB[m]!.includes(cell)) continue;
        bounced.push(m);
        for (const j of NB[m]!) if (j !== cell) turn(j, 1, bumped);
      }
    }
    if (leader === 'piyo') watering = isl.buds.map((b, n) => (NB[b]!.includes(cell) ? n : -1)).filter((n) => n >= 0);
  }
  const after = B.slice();
  let chips = 0, pops = 0, bonusThrow = 0, kingUp = 0, throwMult = 1, didRyu = false, cats = 0, piyo = 0, hugs = 0;
  const gainOne = (n: number, k: number): number => {
    const add = Math.min((n < cfg.buds ? cap : Math.min(cap, cfg.smallCap)) - petals[n]!, k);
    if (add > 0) petals[n]! += add;
    return Math.max(0, add);
  };
  for (const n of watering) gainOne(n, lead!.k);
  let moved = king || !(tw?.id === 'wheel' || tw?.id === 'cloud');
  for (let k = 1; k <= maxWaves; k++) {
    // the thrown die keeps its extra weight only while it still sits on its own cell
    const groups = groupsFor(B, k === 1 && !move ? cell : -1, lv(gifts, 't4') * 2, k === 1 && !move ? rainbow : rules);
    if (!groups.length) {
      if (moved) break;
      // the island moves once, after the throw has settled; what it brings together chains on
      moved = true;
      move = { at: waves.length, cells: [] };
      const rings = tw!.id === 'wheel' ? tw!.cells.map((w) => RING[w]!) : [ROW_CELLS[tw!.row]!];
      for (const [turn, ring] of rings.entries()) {
        const live = ring.filter((i) => B[i]! >= EMPTY);
        const was = live.map((i) => B[i]!);
        live.forEach((i, n) => {
          const to = live[(n + 1) % live.length]!;
          B[to] = was[n]!;
          if (was[n]! >= 0) move!.cells.push({ from: i, to, v: was[n]!, turn });
        });
      }
      if (tw!.id === 'cloud') twist = { ...tw!, row: (tw!.row + 1) % ROWS.length };
      k--;
      continue;
    }
    const popped: Wave['popped'] = [];
    let waveChips = 0;
    for (const g of groups) {
      const sp = g.sp ?? B[g[0]!]!;
      let fam = 0;
      for (const i of g) {
        let c = cfg.base * Math.pow(cfg.pw, lv(gifts, `pw${sp}`));
        if (sp === isl.star) c *= cfg.starVal;
        if (sp === 1 && k > 1 && lv(gifts, 'p1')) c *= cfg.usaChain ** lv(gifts, 'p1');
        // a flower that earlier throws opened triples whatever pops beside it
        if (NB[i]!.some((j) => B[j] === FLOWER && isl.petals[isl.buds.indexOf(j)]! >= open)) c *= cfg.openBonus;
        if (lv(gifts, 'f5') && NB[i]!.some((j) => B[j] === FLOWER)) c *= cfg.near ** lv(gifts, 'f5');
        fam += c;
        if (!popped.some((p) => p.i === i)) popped.push({ i, v: sp });
      }
      if (g.size >= 5) fam *= cfg.family ** lv(gifts, 't2');
      if (leader === 'buu' && g.size >= 4) fam *= lead!.k;
      waveChips += fam * Math.max(1, Math.floor(g.size / 3));
      if (sp === 3 && g.size >= 4 && lv(gifts, 'p3')) {
        throwMult *= 1 + cfg.hug * lv(gifts, 'p3');
        hugs++;
      }
      if (sp === 2) cats += g.length;
      if (sp === 0) piyo += g.length;
      if (sp === 4) kingUp += g.length * lv(gifts, 'p4');
    }
    waveChips *= k;
    if (k > 1) waveChips *= cfg.chain ** lv(gifts, 't1');
    if (k > 1 && leader === 'usa') waveChips *= lead!.k;
    const petalUp: Wave['petalUp'] = [];
    isl.buds.forEach((b, n) => {
      let near = 0;
      for (const p of popped) if (NB[b]!.includes(p.i)) near++;
      if (near) {
        const up = gainOne(n, near * (1 + lv(gifts, 'f2')));
        if (up) petalUp.push({ n, up, to: petals[n]! });
      }
    });
    for (const p of popped) B[p.i] = EMPTY;
    const near = new Set<number>();
    for (const p of popped) for (const j of NB[p.i]!) near.add(j);
    const wb: Bump[] = [];
    for (const j of near) turn(j, 1, wb);
    let ryu = -1;
    if (!didRyu && lv(gifts, 'p5')) {
      const f = popped.find((p) => p.v === 5);
      if (f) {
        didRyu = true;
        ryu = f.i;
        for (const j of NB[f.i]!) {
          if (B[j]! >= 0 && B[j] !== 5) {
            wb.push({ i: j, from: B[j]!, to: 5 });
            B[j] = 5;
          }
        }
      }
    }
    chips += waveChips;
    pops += popped.length;
    waves.push({ k, popped, bumped: wb, chips: waveChips, petalUp, sizes: groups.map((g) => g.size), ryu });
  }
  if (lv(gifts, 'p0') && piyo >= cfg.piyoPer) {
    const up = Math.floor(piyo / cfg.piyoPer) * lv(gifts, 'p0');
    for (let u = 0; u < up; u++) gainOne(smallest(petals), 1);
  }
  // no throw is wasted: when nothing pops, the smallest flower gets a petal
  let watered = -1;
  if (!pops && !king) {
    const n = smallest(petals);
    if (gainOne(n, 1)) watered = n;
  }
  if (lv(gifts, 'p2') && cats >= cfg.cats) bonusThrow = 1;
  throwMult *= cfg.always ** lv(gifts, 't5');
  if (ctx.first) throwMult *= cfg.first ** lv(gifts, 't3');
  if (ctx.last) throwMult *= cfg.last ?? 1;
  chips *= throwMult;
  if (cfg.team !== 1) chips = Math.round(chips * teamMult(gifts, cfg));
  // every ぱお that hopped into the crown makes all later てん grow
  if (cfg.crown && ctx.crowns) chips = Math.round(chips * (1 + cfg.crown * ctx.crowns));
  return { B, after, petals, bumped, waves, chips, pops, bonusThrow, kingUp, throwMult, watered, hugs, move, twist, bounced };
}

/** What the aim preview, the bots and the run itself pass to `simulate`. */
export const contextOf = (S: RunState, cfg: Config = S.cfg ?? CFG): SimContext => ({ gifts: S.gifts, first: S.isl.thrown === 0, last: !S.isl.king && S.isl.throwsLeft === 1, crowns: S.kingMult - 1, cfg, leader: S.leader ?? null });

/** The spots where this die would pop something: the page lights them, so nobody has to hunt. */
export function popSpots(isl: Pick<Island, 'board'> & Partial<Island>, v: number, gifts: Gifts, leader: string | null = null): number[] {
  const out: number[] = [];
  if (isl.twist || leader) {
    // one rule for "does it pop": the throw itself
    for (let c = 0; c < N; c++) {
      if (canPlace(isl.board[c]!) && simulate(isl as Island, c, v, false, { gifts, leader }).pops) out.push(c);
    }
    return out;
  }
  for (let c = 0; c < N; c++) {
    if (!canPlace(isl.board[c]!)) continue;
    const B = isl.board.slice();
    B[c] = v;
    for (const j of NB[c]!) if (B[j]! >= 0) B[j] = (B[j]! + 1) % F;
    if (findGroups(B, c, lv(gifts, 't4') * 2).length) out.push(c);
  }
  return out;
}

const quick = new Int8Array(N), stack = new Int8Array(N), mark = new Uint8Array(N), hit = new Uint8Array(N);
/** min(5, creatures popped) of a throw without gifts: `simulate` without its report, 20 times faster. */
function quickPops(board: readonly number[], cell: number, v: number): number {
  for (let i = 0; i < N; i++) quick[i] = board[i]!;
  quick[cell] = v;
  for (const j of NB[cell]!) if (quick[j]! >= 0) quick[j] = (quick[j]! + 1) % F;
  let pops = 0;
  for (let k = 1; k <= 14; k++) {
    mark.fill(0);
    hit.fill(0);
    let any = false;
    for (let s = 0; s < N; s++) {
      const sp = quick[s]!;
      if (mark[s] || sp < 0) continue;
      let n = 0;
      stack[n++] = s;
      mark[s] = 1;
      for (let q = 0; q < n; q++) {
        for (const j of NB[stack[q]!]!) {
          if (!mark[j] && quick[j] === sp) {
            mark[j] = 1;
            stack[n++] = j;
          }
        }
      }
      if (n < 3) continue;
      any = true;
      pops += n;
      if (pops >= 5) return 5;
      for (let q = 0; q < n; q++) hit[stack[q]!] = 1;
    }
    if (!any) break;
    for (let i = 0; i < N; i++) if (hit[i]) quick[i] = EMPTY;
    for (let i = 0; i < N; i++) {
      if (quick[i]! < 0) continue;
      for (const j of NB[i]!) {
        if (hit[j]) {
          quick[i] = (quick[i]! + 1) % F;
          break;
        }
      }
    }
  }
  return pops;
}

/**
 * Two pinwheels may share cells: their rings turn one after the other, and somebody can be carried
 * by both. Where everybody ends up, for a picture that moves them all at once.
 */
export function netMoves(cells: readonly { from: number; to: number; turn: number }[]): { from: number; to: number }[] {
  const start = new Map<number, number>(); // cell -> where the one standing there came from
  for (const turn of new Set(cells.map((m) => m.turn))) {
    const ring = cells.filter((m) => m.turn === turn), who = ring.map((m) => start.get(m.from) ?? m.from);
    for (const m of ring) start.delete(m.from);
    ring.forEach((m, i) => start.set(m.to, who[i]!));
  }
  return [...start].map(([to, from]) => ({ from, to }));
}

// ---------------------------------------------------------------- a run

export function createRun({ seed = 1, cfg: base = CFG, team = [], leader = null, stake = 0, map = false, force = null, first = false }: RunOptions = {}): Run {
  const staked = stakeCfg(base, stake), cfg = first ? { ...staked, goals: [FIRST_GOAL, ...staked.goals.slice(1)] } : staked;
  const mapRand = rng(seed * 32452843 + 7), twistRand = rng(seed * 49979687 + 13);
  const starRand = rng(seed * 613 + 29), boardRand = rng(seed * 7919 + 11), handRand = rng(seed * 104729 + 5), giftRand = rng(seed * 15485863 + 3);
  const S: RunState = {
    seed, gifts: {}, order: [], island: 0, hearts: cfg.hearts, phase: 'play', isl: null as unknown as Island, hand: [], offer: [],
    score: 0, banks: 0, bestBloom: 1, cleared: 0, kingMult: 1, over: false, win: false, throwsUsed: 0, history: [], lost: null,
  } as unknown as RunState;
  // only what a run uses is stored, so that a plain run has the same state as before
  Object.defineProperty(S, 'cfg', { value: cfg });
  if (leader) S.leader = leader;
  if (stake) S.stake = stake;
  if (map) Object.assign(S, { map: [], visited: [] });
  // a starting team, for later rounds: owned before the first island, not part of the shelf's five
  for (const id of team) S.gifts[id] = lv(S.gifts, id) + 1;

  /** A species number; "よく でる" tilts it. */
  function draw(rand: () => number): number {
    const l0 = leader ? LEADERS[leader]! : null;
    if (l0 && l0.more && rand() < l0.more) return l0.sp;
    for (let s = 0; s < F; s++) {
      const l = S.gifts[`mo${s}`];
      if (l && rand() < cfg.moreP * l) return s;
    }
    return Math.floor(rand() * F);
  }
  const rulesNow = (): Rules => ({ leader });
  /** Pieces stand inside the garden, away from the flowers and from each other. */
  function place(n: number, taken: number[]): number[] {
    const out: number[] = [];
    for (let it = 0; it < 500 && out.length < n; it++) {
      const i = Math.floor(twistRand() * N);
      if (NB[i]!.length < 4 || taken.includes(i) || out.includes(i) || out.some((j) => NB[j]!.includes(i))) continue;
      out.push(i);
    }
    return out;
  }
  /** A refill never hands out a free pop: every chain comes from a throw. */
  function fill(B: number[], cells: readonly number[]): void {
    for (const i of cells) {
      const v = draw(boardRand);
      for (let k = 0; k < F; k++) {
        B[i] = (v + k) % F;
        if (!groupsFor(B, -1, 0, rulesNow()).some((g) => g.includes(i))) break;
      }
    }
  }
  function drawHand(): void {
    const h = S.hand;
    while (h.length < 3) h.push(draw(handRand));
    for (let k = 0; k < 3; k++) if (h[0] === h[1] && h[1] === h[2]) h[2] = (h[2]! + 1 + k) % F;
  }
  function newIsland(king = false, small = false, pick: MapChoice | null = null): void {
    const { gifts } = S, old = S.isl as Island | null;
    const buds = BUD_CELLS.slice(0, king ? cfg.buds : cfg.buds + lv(gifts, 'f0'));
    const board = new Array<number>(N).fill(EMPTY);
    for (const b of buds) board[b] = FLOWER;
    // a retry keeps the island it lost: same twist, new board
    const id: TwistId | null = king ? null : pick ? pick.twist : force && S.island ? (force as TwistId) : (old?.twist?.id ?? null);
    const rocks = king || !cfg.rocks ? [] : place(cfg.rocks, BUD_CELLS);
    for (const i of rocks) board[i] = ROCK;
    let twist: Island['twist'] = null;
    if (id) {
      const d = TWISTS[id];
      const cells = id === 'cloud' ? [] : place(d.n, [...BUD_CELLS, ...rocks]);
      twist = { id, cells, row: 0 };
      if (id === 'mush') for (const i of cells) board[i] = MUSH;
      if (id === 'wheel') for (const i of cells) board[i] = WHEEL;
    }
    S.isl = null as unknown as Island;
    fill(board, [...Array(N).keys()].filter((i) => board[i] === EMPTY));
    const start = 1 + 2 * lv(gifts, 'f1');
    const keep = lv(gifts, 'f4') && old ? old.petals : [];
    const petals = buds.map((_, i) => Math.min(i < cfg.buds ? capOf(gifts, cfg) : cfg.smallCap, Math.max(start, Math.ceil((keep[i] ?? 0) * cfg.keep))));
    const drawn = king ? -1 : (Math.floor(starRand() * F) + S.island) % F;
    const star = king ? -1 : pick ? pick.star : (map && old?.twist ? old.star : drawn);
    S.isl = {
      board, buds, petals, star, bank: 0, throwsLeft: king ? 1 : cfg.throws + cfg.more * lv(gifts, 't0') + (leader === 'nyan' ? LEADERS.nyan!.k : 0), thrown: 0, extra: 0, king, small,
      goal: king ? 0 : Math.round((cfg.goals[S.island]! * (twist && S.island ? TWISTS[twist.id].goal[S.island - 1]! : 1)) / 100) * 100, twist,
    };
    S.hand = [];
    drawHand();
    if (king) S.kingV = draw(handRand);
    S.phase = king ? 'king' : 'play';
    prime();
  }
  /** The very first throw of a run always pops something big, wherever it lands. */
  function prime(): void {
    if (cfg.noPrime || S.island !== 0 || S.throwsUsed || S.isl.king) return;
    const isl = S.isl, values = [...new Set(S.hand)];
    const score = (): number => {
      let ok = 0;
      for (const v of values) for (let c = 0; c < N; c++) if (canPlace(isl.board[c]!)) ok += quickPops(isl.board, c, v);
      return ok;
    };
    const goal = values.length * 5 * isl.board.filter(canPlace).length * 0.97;
    let cur = score();
    for (let it = 0; it < 400 && cur < goal; it++) {
      const i = Math.floor(boardRand() * N), old = isl.board[i]!;
      if (old < 0) continue;
      isl.board[i] = (old + 1 + Math.floor(boardRand() * (F - 1))) % F;
      if (groupsFor(isl.board, -1, 0, rulesNow()).length) {
        isl.board[i] = old;
        continue;
      }
      const s = score();
      if (s >= cur) cur = s;
      else isl.board[i] = old;
    }
  }

  function makeOffer(): string[] {
    const open = GIFTS.filter((g) => lv(S.gifts, g.id) < g.max);
    const take = (list: GiftDef[]): GiftDef => list.splice(Math.floor(giftRand() * list.length), 1)[0]!;
    const mine = new Set(S.order.map((id) => GIFT[id]!.sp).filter((s) => s >= 0));
    const out: string[] = [];
    // one card is a partner of something already owned, so that teams can form
    const partner = cfg.mixOffer ? open.filter((g) => S.order.some((id) => teamIdOf(id) === teamIdOf(g.id))) : open.filter((g) => (g.sp >= 0 && mine.has(g.sp)) || S.order.some((id) => GIFT[id]!.cat === g.cat && g.sp < 0));
    if (partner.length) out.push(take(partner).id);
    const rest = open.filter((g) => !out.includes(g.id));
    while (out.length < (cfg.offerN ?? 3) && rest.length) {
      const g = take(rest);
      if (out.some((id) => GIFT[id]!.cat === g.cat) && rest.length > 3) continue;
      out.push(g.id);
    }
    if (cfg.mixOffer) out.push(...out.splice(0, Math.floor(giftRand() * out.length)));
    return out;
  }

  /** Returns the events for the page, or null when the command is not possible now. */
  function cmd(c: Command): GameEvent[] | null {
    if (S.over) return null;
    const ev: GameEvent[] = [];
    if (c.type === 'gift') {
      if (S.phase !== 'gift') return null;
      const id = S.offer[c.i];
      if (!id) return null;
      S.gifts[id] = lv(S.gifts, id) + 1;
      S.order.push(id);
      S.offer = [];
      if (map && S.island < cfg.islands) {
        S.map = makeMap();
        S.phase = 'map';
        ev.push({ t: 'map', choices: S.map!.slice() });
        return ev;
      }
      if (S.island >= cfg.islands) {
        newIsland(true);
        ev.push({ t: 'island', king: true });
      } else {
        newIsland();
        ev.push({ t: 'island', n: S.island });
      }
      return ev;
    }
    if (c.type === 'isle') {
      const pick = S.phase === 'map' ? S.map![c.i] : null;
      if (!pick) return null;
      S.visited!.push(pick.twist);
      S.map = [];
      newIsland(false, false, pick);
      ev.push({ t: 'island', n: S.island });
      return ev;
    }
    if (c.type !== 'throw' || (S.phase !== 'play' && S.phase !== 'king')) return null;
    const isl = S.isl, king = isl.king, slot = c.slot | 0, v = king ? S.kingV : S.hand[slot];
    if (!(c.cell >= 0 && c.cell < N) || !canPlace(isl.board[c.cell]!) || v === undefined) return null;
    const r = simulate(isl, c.cell, v, king, contextOf(S, cfg));
    S.throwsUsed++;
    isl.thrown++;
    isl.throwsLeft--;
    S.kingMult += r.kingUp;
    ev.push({ t: 'throw', cell: c.cell, v, king, slot, bumped: r.bumped, after: r.after, ...(r.bounced.length ? { bounced: r.bounced } : {}) });
    r.waves.forEach((w, n) => {
      if (r.move && r.move.at === n) ev.push({ t: 'move', cells: r.move.cells });
      ev.push({ t: 'wave', ...w });
    });
    if (r.move && r.move.at === r.waves.length) ev.push({ t: 'move', cells: r.move.cells });
    isl.twist = r.twist;
    isl.board = r.B;
    isl.petals = r.petals;
    isl.bank += r.chips;
    ev.push({ t: 'result', chips: r.chips, pops: r.pops, mult: r.throwMult, waves: r.waves.length, bank: isl.bank, petals: r.petals.slice(), watered: r.watered, crowns: r.kingUp });
    if (r.bonusThrow && isl.extra < cfg.catDice * lv(S.gifts, 'p2') && !king) {
      isl.extra++;
      isl.throwsLeft++;
      ev.push({ t: 'bonus' });
    }
    if (king) return finishKing(ev);
    const holes: number[] = [];
    for (let i = 0; i < N; i++) if (isl.board[i] === EMPTY) holes.push(i);
    fill(isl.board, holes);
    ev.push({ t: 'refill', cells: holes, board: isl.board.slice() });
    S.hand[slot] = draw(handRand);
    drawHand();
    if (isl.throwsLeft <= 0 || isl.bank * bloomOf(isl.petals) >= isl.goal) bloom(ev);
    return ev;
  }

  function bloom(ev: GameEvent[]): void {
    const isl = S.isl;
    const mult = bloomOf(isl.petals), reached = isl.bank * mult, win = reached >= isl.goal;
    const spare = win ? isl.throwsLeft : 0, total = reached * (1 + spare);
    S.history.push({ island: S.island, total, reached, bank: isl.bank, mult, spare, thrown: isl.thrown, win });
    ev.push({ t: 'bloom', petals: isl.petals.slice(), bank: isl.bank, mult, spare, reached, total, goal: isl.goal, win });
    if (win) {
      S.score += total;
      S.banks += isl.bank;
      S.bestBloom = Math.max(S.bestBloom, mult);
      S.cleared++;
      S.island++;
      S.offer = makeOffer();
      S.phase = 'gift';
      ev.push({ t: 'offer', offer: S.offer.slice() });
      return;
    }
    if (S.hearts > 0) {
      S.hearts--;
      newIsland();
      ev.push({ t: 'retry', hearts: S.hearts, short: isl.goal - total });
      return;
    }
    S.score += total;
    S.lost = { island: S.island, short: isl.goal - total, goal: isl.goal, total };
    if (cfg.kingForAll) {
      // nobody leaves without fireworks: the King still comes, with a smaller circle
      newIsland(true, true);
      ev.push({ t: 'island', king: true, small: true });
      return;
    }
    S.over = true;
    S.phase = 'over';
    ev.push({ t: 'over', win: false, score: S.score, ...S.lost });
  }

  /** Two islands not yet visited, each with its own favourite animal. */
  function makeMap(): MapChoice[] {
    const pool = (Object.keys(TWISTS) as TwistId[]).filter((t) => !S.visited!.includes(t));
    const stars = [0, 1, 2, 3, 4, 5];
    const out: MapChoice[] = [];
    while (out.length < 2) {
      const twist = pool.splice(Math.floor(mapRand() * pool.length), 1)[0]!;
      out.push({ twist, star: stars.splice(Math.floor(mapRand() * stars.length), 1)[0]! });
    }
    return out;
  }

  /** Everything the run built, all at once. */
  function finishKing(ev: GameEvent[]): GameEvent[] {
    const isl = S.isl;
    const mult = 1 + S.cleared + (S.kingMult - 1), base = isl.bank + S.banks, bl = Math.max(S.bestBloom, bloomOf(isl.petals));
    const total = base * bl * mult;
    S.score += total;
    S.over = true;
    S.win = !S.lost;
    S.phase = 'over';
    S.kingScore = total;
    ev.push({ t: 'king', base, bloom: bl, mult, total });
    ev.push({ t: 'over', win: S.win, score: S.score, ...(S.lost ?? {}) });
    return ev;
  }

  newIsland();
  return { S, cmd, cfg };
}
