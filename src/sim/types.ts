/** Shapes of the rules core: what the page, the bots and the save read. */

export interface Cell {
  x: number;
  y: number;
  r: number;
  i: number;
}

/** A connected family of equal creatures; `size` can count the thrown die more than once. */
export interface Group extends Array<number> {
  size: number;
}

export type GiftCat = 'power' | 'more' | 'self' | 'flower' | 'throw';
export interface GiftDef {
  id: string;
  name: string;
  max: number;
  cat: GiftCat;
  /** The species it belongs to, or -1. */
  sp: number;
}
export type Gifts = Record<string, number>;

export interface Config {
  open: number;
  openBonus: number;
  islands: number;
  throws: number;
  hearts: number;
  buds: number;
  cap: number;
  goals: number[];
  base: number;
  pw: number;
  starVal: number;
  moreP: number;
  noPrime?: boolean;
}

export interface Island {
  /** 0..5 = a creature, -1 = empty, -2 = a flower. */
  board: number[];
  buds: number[];
  petals: number[];
  /** The favourite species of this island, worth `starVal` times more; -1 for the King. */
  star: number;
  bank: number;
  throwsLeft: number;
  thrown: number;
  extra: number;
  king: boolean;
  goal: number;
}

export interface Bump {
  i: number;
  from: number;
  to: number;
}
export interface Wave {
  k: number;
  popped: { i: number; v: number }[];
  bumped: Bump[];
  chips: number;
  petalUp: { n: number; up: number; to: number }[];
  sizes: number[];
}
export interface SimResult {
  B: number[];
  after: number[];
  petals: number[];
  bumped: Bump[];
  waves: Wave[];
  chips: number;
  pops: number;
  bonusThrow: number;
  kingUp: number;
  throwMult: number;
  watered: number;
}
export interface SimContext {
  gifts: Gifts;
  first?: boolean;
}

export interface HistoryRow {
  island: number;
  total: number;
  reached: number;
  bank: number;
  mult: number;
  spare: number;
  thrown: number;
  win: boolean;
}

export type Phase = 'play' | 'king' | 'gift' | 'over';
export interface RunState {
  seed: number;
  gifts: Gifts;
  order: string[];
  island: number;
  hearts: number;
  phase: Phase;
  isl: Island;
  hand: number[];
  offer: string[];
  score: number;
  banks: number;
  bestBloom: number;
  cleared: number;
  kingMult: number;
  kingV?: number;
  kingScore?: number;
  over: boolean;
  win: boolean;
  throwsUsed: number;
  history: HistoryRow[];
}

export type Command = { type: 'throw'; slot: number; cell: number } | { type: 'gift'; i: number };

export type GameEvent =
  | { t: 'island'; king?: boolean; n?: number }
  | { t: 'throw'; cell: number; v: number; king: boolean; slot: number; bumped: Bump[]; after: number[] }
  | ({ t: 'wave' } & Wave)
  | { t: 'result'; chips: number; pops: number; mult: number; waves: number; bank: number; petals: number[]; watered: number }
  | { t: 'bonus' }
  | { t: 'refill'; cells: number[]; board: number[] }
  | { t: 'bloom'; petals: number[]; bank: number; mult: number; spare: number; reached: number; total: number; goal: number; win: boolean }
  | { t: 'offer'; offer: string[] }
  | { t: 'retry'; hearts: number; short: number }
  | { t: 'king'; base: number; bloom: number; mult: number; total: number }
  | { t: 'over'; win: boolean; score: number; short?: number; goal?: number; total?: number };

export interface Run {
  S: RunState;
  cmd(c: Command): GameEvent[] | null;
  cfg: Config;
}
