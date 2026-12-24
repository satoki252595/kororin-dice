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
  /** Set when candy plates or the ぱお leader are in play: the family's species. */
  sp?: number;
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
  /** Extra draw chance per level of "よく でる". */
  moreP: number;
  // how strong each gift is, per level
  chain: number;
  family: number;
  first: number;
  always: number;
  usaChain: number;
  hug: number;
  near: number;
  piyoPer: number;
  /** にゃん in one throw that hand over a die. */
  cats: number;
  /** Dice the にゃん can hand over per island and level. */
  catDice: number;
  /** Dice per level of "なげる かず". */
  more: number;
  bigCap: number;
  smallCap: number;
  keep: number;
  /** Each ぱお in the crown makes all later てん grow by this share. */
  crown: number;
  /** Without `pairs`, each further gift of the largest theme multiplies all てん by this; 1 = off. */
  team: number;
  /** Every animal with two or more cards doubles all てん once; a third card of it adds nothing. */
  pairs?: boolean;
  /** The partner card of an offer is one of an owned team, at any of the three places. */
  mixOffer: boolean;
  /** A lost run also ends with the King (with a small circle). */
  kingForAll: boolean;
  /** The last throw of an island counts this many times; without it once. */
  last?: number;
  noPrime?: boolean;
  /** What flag 1 makes of the goals; without it as the ladder says. */
  stakeStep?: number;
  /** Stake ladder. */
  rocks?: number;
  offerN?: number;
}
export interface Twist {
  id: import('./ext-data.ts').TwistId;
  /** Ice and candy: plates under creatures. Mushroom and pinwheel: blocked cells. */
  cells: number[];
  /** The cloud's row. */
  row: number;
}
export interface MapChoice {
  twist: import('./ext-data.ts').TwistId;
  star: number;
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
  /** The King of a lost run: a circle of 7 cells instead of 19. */
  small: boolean;
  goal: number;
  twist: Twist | null;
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
  /** The りゅう whose neighbours turned into りゅう in this wave, or -1. */
  ryu: number;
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
  /** ぶう families that hugged (gift p3). */
  hugs: number;
  /** Pinwheel or cloud: after `at` waves these creatures slid. */
  /** `turn`: which ring it belongs to; the rings turn one after the other. */
  move: { at: number; cells: { from: number; to: number; v: number; turn: number }[] } | null;
  /** The twist after the throw (the cloud moved on). */
  twist: Twist | null;
  /** Mushrooms that bounced. */
  bounced: number[];
}
export interface SimContext {
  gifts: Gifts;
  first?: boolean;
  /** The last throw of an island (never the King). */
  last?: boolean;
  /** ぱお that already hopped into the crown. */
  crowns?: number;
  cfg?: Config;
  leader?: string | null;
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

export type Phase = 'play' | 'king' | 'gift' | 'map' | 'over';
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
  /** Where the run was lost; the King comes anyway. */
  lost: { island: number; short: number; goal: number; total: number } | null;
  /** Not enumerable: the config with the stake rows applied. */
  cfg?: Config;
  leader?: string;
  stake?: number;
  /** The two islands to choose from while phase is 'map'. */
  map?: MapChoice[];
  visited?: string[];
}

export interface RunOptions {
  seed?: number;
  cfg?: Config;
  /** Gifts owned from the start (starting teams, a later round). */
  team?: readonly string[];
  leader?: string | null;
  /** 0..8 */
  stake?: number;
  /** Choose between two twisted islands after each gift; off = the game as it is. */
  map?: boolean;
  /** Tests and a daily island: the same twist on islands 2..5. */
  force?: string | null;
  /** The very first run of a player: its first island has a lower goal. */
  first?: boolean;
}

export type Command = { type: 'throw'; slot: number; cell: number } | { type: 'gift'; i: number } | { type: 'isle'; i: number };

export type GameEvent =
  | { t: 'island'; king?: boolean; small?: boolean; n?: number }
  | { t: 'throw'; cell: number; v: number; king: boolean; slot: number; bumped: Bump[]; after: number[]; bounced?: number[] }
  | ({ t: 'wave' } & Wave)
  | { t: 'move'; cells: { from: number; to: number; v: number; turn: number }[] }
  | { t: 'map'; choices: MapChoice[] }
  | { t: 'result'; chips: number; pops: number; mult: number; waves: number; bank: number; petals: number[]; watered: number; crowns: number }
  | { t: 'bonus' }
  | { t: 'refill'; cells: number[]; board: number[] }
  | { t: 'bloom'; petals: number[]; bank: number; mult: number; spare: number; reached: number; total: number; goal: number; win: boolean }
  | { t: 'offer'; offer: string[] }
  | { t: 'retry'; hearts: number; short: number }
  | { t: 'king'; base: number; bloom: number; mult: number; total: number }
  | { t: 'over'; win: boolean; score: number; island?: number; short?: number; goal?: number; total?: number };

export interface Run {
  S: RunState;
  cmd(c: Command): GameEvent[] | null;
  cfg: Config;
}
