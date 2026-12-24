/**
 * What stays when a run is over: the save, and the plain rules of what opens when. No DOM and no
 * clock in here (the day comes in from outside), so all of it can be tested with numbers.
 */
import { SPECIES } from '../art/cast';
import { LEADERS, OLD_RULES, RULES, STAKES, TWISTS } from '../sim/core';
import type { TwistId } from '../sim/ext-data';
import type { Command, RunOptions } from '../sim/types';

/** An unfinished run: how it began and every command; playing them again gives the same state. */
export interface Progress {
  /** RULES of src/sim when the run was played; by other rules it would be another run. */
  rules: number;
  seed: number;
  cmds: Command[];
  mode: 'free' | 'day';
  /** The day of a daily island, 'YYYY-MM-DD'. */
  day: string | null;
  leader: string | null;
  stake: number;
  map: boolean;
  force: string | null;
  /** The very first run of this player. */
  first: boolean;
  /** Islands of this run (Theme.id) where an older best was beaten; they are told on the result. */
  recs?: string[];
}
/** `rules`: only in a run that is finished by the rules it began with. */
export type RunPlan = Omit<Progress, 'rules' | 'cmds'> & { rules?: number };
export const planOptions = (p: RunPlan): RunOptions => ({ cfg: OLD_RULES[p.rules ?? RULES], seed: p.seed, leader: p.leader, stake: p.stake, map: p.map, force: p.force, first: p.first });
export const plainPlan = (seed: number): RunPlan => ({ seed, mode: 'free', day: null, leader: null, stake: 0, map: false, force: null, first: false });

export interface SaveData {
  /** Runs begun, and runs played to their King. */
  runs: number;
  done: number;
  wins: number;
  best: number;
  /** Most islands cleared in one run. */
  far: number;
  /** Gifts that were offered, and gifts taken, at least once. */
  seen: string[];
  taken: string[];
  /** What was explained once and need not be again. */
  told: string[];
  music: boolean;
  effects: boolean;
  /** Islands cleared, creatures popped per animal, golden dice popped. */
  isles: number;
  pops: number[];
  gold: number;
  /** Longest chain and won runs as leader, per animal. */
  chain: number[];
  led: number[];
  /** Best single island score per picture (Theme.id). */
  lands: Record<string, number>;
  /** Best total of an own run per leader, and per flag ('0' = none). */
  leads: Record<string, number>;
  flags: Record<string, number>;
  /** A flag was opened and chosen for the player: the home says so once. */
  raised: boolean;
  /** Chosen on the title: a leader ('' = none) and a flag. */
  leader: string;
  flag: number;
  /** Highest flag that may be chosen. */
  stake: number;
  /** Accessories owned, not yet looked at, and worn (one per animal, '' = none). */
  got: string[];
  fresh: string[];
  wear: string[];
  /** Days with a finished daily island, and the best of the last one. */
  stamps: string[];
  daily: { day: string; best: number } | null;
  run: Progress | null;
  dayRun: Progress | null;
}
const six = (): number[] => [0, 0, 0, 0, 0, 0];
export const freshSave = (): SaveData => ({
  runs: 0, done: 0, wins: 0, best: 0, far: 0, seen: [], taken: [], told: [], music: true, effects: true, isles: 0, pops: six(), gold: 0, chain: six(), led: six(), lands: {}, leads: {}, flags: {}, raised: false,
  leader: '', flag: 0, stake: 0, got: [], fresh: [], wear: ['', '', '', '', '', ''], stamps: [], daily: null, run: null, dayRun: null,
});
/** Version 1 kept no counts: what can be told from it is taken over, a run of old rules is not. */
export const migrations = {
  1: (d: Record<string, unknown>): Record<string, unknown> => {
    const n = (k: string): number => (typeof d[k] === 'number' && Number.isFinite(d[k]) ? (d[k] as number) : 0);
    const wins = n('wins'), done = Math.max(wins, n('best') > 0 ? 1 : 0, n('runs') - (d.run ? 1 : 0));
    return { ...d, done, taken: Array.isArray(d.seen) ? d.seen : [], isles: wins ? wins * 5 : n('far'), stake: wins ? 1 : 0 };
  },
  // version 2 kept one best for all flags and did not say of which: it stands where every player began
  2: (d: Record<string, unknown>): Record<string, unknown> => ({ ...d, flags: typeof d.best === 'number' && d.best > 0 ? { 0: d.best } : {} }),
};

/** Picture of the title and of the first island: it follows the months (index in THEMES). */
export const seasonOf = (now: Date): number => [3, 3, 1, 1, 0, 0, 2, 2, 0, 0, 0, 3][now.getMonth()]!;

const RUNS = ['run', 'dayRun'] as const;
const NULLABLE = ['daily', ...RUNS];
/** A damaged save must not stop the game: what has the wrong form starts again. True if a run was lost. */
export function repair(d: SaveData): boolean {
  const all = d as unknown as Record<string, unknown>;
  const bad = (x: unknown, v: unknown): boolean =>
    typeof x !== typeof v || x === null || Array.isArray(x) !== Array.isArray(v) || (typeof x === 'number' && !Number.isFinite(x)) ||
    // lists of six numbers or names; other lists hold names only
    (Array.isArray(v) && Array.isArray(x) && (v.length ? x.length !== v.length || x.some((e) => bad(e, v[0])) : x.some((e) => typeof e !== 'string')));
  for (const [k, v] of Object.entries(freshSave())) if (!NULLABLE.includes(k) && bad(all[k], v)) all[k] = v;
  for (const list of [d.lands, d.leads, d.flags]) for (const [k, v] of Object.entries(list)) if (bad(v, 0)) delete list[k];
  if (d.daily && (typeof d.daily !== 'object' || typeof d.daily.day !== 'string' || !Number.isFinite(d.daily.best))) d.daily = null;
  if (d.leader && !openLeaders(d).includes(d.leader)) d.leader = '';
  d.stake = Math.max(0, Math.min(STAKES.length, Math.floor(d.stake)));
  d.flag = Math.max(0, Math.min(d.stake, Math.floor(d.flag)));
  d.wear = d.wear.map((id) => (d.got.includes(id) ? id : ''));
  let lost = false;
  for (const k of RUNS) {
    const r = d[k] as Partial<Progress> | null;
    if (!r) d[k] = null;
    else if ((r.rules !== RULES && !OLD_RULES[r.rules!]) || !Number.isFinite(r.seed) || !Array.isArray(r.cmds) || (r.leader && !LEADERS[r.leader]) || (r.force && !TWISTS[r.force as TwistId]) || (r.mode === 'day') !== (k === 'dayRun')) {
      d[k] = null;
      lost = true;
    } else {
      d[k] = { ...plainPlan(r.seed!), ...r } as Progress;
      if (r.recs && bad(r.recs, [])) delete d[k]!.recs;
    }
  }
  return lost;
}

// ---------------------------------------------------------------- leaders and flags

export const LEADER_IDS = Object.keys(LEADERS);
/** One more after every finished run, won or lost. */
export const openLeaders = (d: Pick<SaveData, 'done'>): string[] => LEADER_IDS.slice(0, d.done);
export const leaderName = (id: string): string => SPECIES[LEADERS[id]!.sp]!.name;

// ---------------------------------------------------------------- the island of the day

export interface Daily {
  day: string;
  /** '12がつ 24にち' */
  date: string;
  words: string;
  plan: RunPlan;
}
const two = (n: number): string => String(n).padStart(2, '0');
export function dailyOf(now: Date): Daily {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate(), week = now.getDay();
  const day = `${y}-${two(m + 1)}-${two(d)}`;
  const seed = 2_000_000 + Math.round((Date.UTC(y, m, d) - Date.UTC(2026, 0, 1)) / 86_400_000);
  const force = ([null, 'mush', 'wheel', 'cloud', 'ice', 'candy', null] as const)[week]!, leader = week === 6 ? 'usa' : week === 0 ? 'buu' : null;
  return {
    day, date: `${m + 1}がつ ${d}にち`, words: force ? TWISTS[force].words : `${leaderName(leader!)}が リーダー`,
    plan: { ...plainPlan(seed), mode: 'day', day, leader, force },
  };
}

// ---------------------------------------------------------------- accessories

type Count = 'done' | 'wins' | 'isles' | 'gold' | 'stamps' | number;
/** [id, what is counted (a number = popped creatures of that species), how many]. In this order. */
const RULESET: readonly (readonly [string, Count, number])[] = [
  ['hanakazari', 'done', 1], ['hoshi', 'gold', 1], ['ribon', 'isles', 6], ['goggle', 0, 60], ['clover', 1, 100], ['propeller', 'done', 3], ['tongari', 'wins', 1],
  ['suzu', 2, 170], ['happa', 'stamps', 2], ['heart', 3, 240], ['candy', 4, 300], ['maru', 5, 380], ['futaba', 'stamps', 4], ['majo', 'done', 8], ['wakka', 'isles', 30],
  ['muffler', 0, 500], ['ichigo', 'gold', 12], ['choutai', 1, 650], ['heartmegane', 2, 800], ['sakuranbo', 'stamps', 8], ['yodare', 3, 950], ['mugiwara', 'wins', 5],
  ['chou', 4, 1100], ['cook', 'isles', 80], ['hoshimegane', 5, 1250], ['silk', 'done', 25], ['medal', 'stamps', 15], ['beret', 'wins', 10],
];
export const ITEM_IDS = RULESET.map((r) => r[0]);
type Counts = Pick<SaveData, 'done' | 'wins' | 'isles' | 'gold' | 'stamps' | 'pops' | 'got'>;
const have = (d: Counts, c: Count): number => (typeof c === 'number' ? d.pops[c]! : c === 'stamps' ? d.stamps.length : d[c]);

export interface Goal {
  id: string;
  /** What is still to do, with the number that is left. */
  words: string;
  share: number;
}
export function goalOf(d: Counts, id: string): Goal {
  const [, c, n] = RULESET.find((r) => r[0] === id)!, left = Math.max(0, n - have(d, c));
  const words = typeof c === 'number' ? `はじけた ${SPECIES[c]!.name} あと ${left}ひき`
    : { done: `あと ${left}かい あそぶ`, wins: `おうさまの おまつりを あと ${left}かい`, isles: `しまを あと ${left}こ クリア`, gold: `きんの サイコロを あと ${left}こ`, stamps: `きょうの しまの スタンプを あと ${left}こ` }[c];
  return { id, words, share: Math.min(1, have(d, c) / n) };
}
/** Everything that is earned by now and not owned yet; it is owned from here on. */
export function unlock(d: Counts & Pick<SaveData, 'fresh'>): string[] {
  const won = RULESET.filter(([id, c, n]) => !d.got.includes(id) && have(d, c) >= n).map((r) => r[0]);
  d.got.push(...won);
  d.fresh.push(...won);
  return won;
}

/** The nearest thing to play for; `cleared` = islands cleared just now at the highest flag. */
export type Next = { kind: 'leader'; id: string; words: string; share: number } | { kind: 'flag'; n: number; words: string; share: number } | ({ kind: 'item' } & Goal);
export function nextOf(d: SaveData, cleared: number): Next | null {
  const soon = LEADER_IDS[d.done];
  if (soon) return { kind: 'leader', id: soon, words: 'あと 1かい あそぶ', share: d.done / (d.done + 1) };
  const all: Next[] = ITEM_IDS.filter((id) => !d.got.includes(id)).map((id) => ({ kind: 'item', ...goalOf(d, id) }));
  if (d.stake < STAKES.length) all.push({ kind: 'flag', n: d.stake + 1, words: d.stake ? `はた ${d.stake}で おうさまの おまつり` : 'おうさまの おまつりを 1かい', share: cleared / 6 });
  return all.length ? all.reduce((a, b) => (b.share > a.share ? b : a)) : null;
}

// ---------------------------------------------------------------- the end of a run

export interface Finished {
  score: number;
  win: boolean;
  cleared: number;
}
/** One line on the result, beside the total. */
export interface Rec {
  kind: 'flag' | 'leader' | 'land';
  id: string;
}
/** An island was cleared: true if an older best was beaten (the first score there is none). */
export function finishLand(d: SaveData, plan: Pick<RunPlan, 'recs'>, theme: string, score: number): void {
  const old = d.lands[theme] ?? 0;
  d.isles++;
  if (score <= old) return;
  d.lands[theme] = score;
  if (old > 0) plan.recs = [...(plan.recs ?? []).filter((id) => id !== theme), theme];
}
export interface Outcome {
  /** Best score before this run. */
  before: number;
  isBest: boolean;
  /** The best of all own runs: one more salvo. */
  top: boolean;
  /** Other records, the rarest first; with the line of the total never more than two. */
  recs: Rec[];
  /** Best of the day before this run (daily island only). */
  dayBest: number | null;
  leader: string | null;
  flag: number | null;
  items: string[];
  stamp: boolean;
  next: Next | null;
}
/** Enter a finished run in the save, once, the moment it is decided. */
export function finishRun(d: SaveData, plan: RunPlan, o: Finished): Outcome {
  const before = d.best, free = plan.mode === 'free';
  let leader: string | null = null, flag: number | null = null, stamp = false, dayBest: number | null = null;
  d.done++;
  if (d.done <= LEADER_IDS.length) leader = LEADER_IDS[d.done - 1]!;
  const top = free && o.score > before, isBest = free ? top : o.score > (d.daily?.day === plan.day ? d.daily!.best : 0);
  const recs: Rec[] = [];
  if (free) {
    d.best = Math.max(d.best, o.score);
    for (const [kind, list, id] of [['flag', d.flags, String(plan.stake)], ['leader', d.leads, plan.leader ?? '']] as const) {
      const old = list[id] ?? 0;
      if (!id || o.score <= old) continue;
      list[id] = o.score;
      // the best of all is the best of its flag and leader too: that needs no line
      if (old > 0 && !top) recs.push({ kind, id });
    }
  }
  // the later island is the harder one
  recs.push(...[...(plan.recs ?? [])].reverse().map((id): Rec => ({ kind: 'land', id })));
  d.far = Math.max(d.far, o.cleared);
  if (o.win) {
    d.wins++;
    if (plan.leader) d.led[LEADERS[plan.leader]!.sp]!++;
    if (plan.stake === d.stake && d.stake < STAKES.length) {
      flag = d.flag = ++d.stake;
      d.raised = true;
    }
  }
  if (plan.day) {
    dayBest = d.daily?.day === plan.day ? d.daily.best : 0;
    // a run begun yesterday and finished today must not hide today's best
    if (!d.daily || d.daily.day <= plan.day) d.daily = { day: plan.day, best: Math.max(dayBest, o.score) };
    if (!d.stamps.includes(plan.day)) {
      d.stamps = [...d.stamps, plan.day].slice(-800);
      stamp = true;
    }
  }
  return { before, isBest, top, recs: recs.slice(0, isBest && o.score > 0 ? 1 : 2), dayBest, leader, flag, items: unlock(d), stamp, next: nextOf(d, plan.stake === d.stake ? o.cleared : 0) };
}
