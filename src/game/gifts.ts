/** What a gift is called on its card, and when its icon should jump because it just worked. */
import { SPECIES } from '../art/cast';
import { CFG, FLOWER, GIFT, lv, NB, openAt, teamIdOf } from '../sim/core';
import type { Gifts, Wave } from '../sim/types';

export const giftText = (id: string): string => GIFT[id]!.name;
/** The big sign on the icon ("×5", "+1"), read from the text so it can never disagree with it. */
export function giftSign(id: string): string {
  const t = GIFT[id]!.name;
  const times = /(\d+)ばい/.exec(t), plus = /\+(\d+)/.exec(t), n = /(\d+)/.exec(t);
  return times ? `×${times[1]}` : plus ? `+${plus[1]}` : n ? n[1]! : '';
}

/** Band colour of a card: the colour of the animal whose team it belongs to. */
export function giftColor(id: string): [string, string] {
  const s = SPECIES[teamIdOf(id)]!;
  return [s.body, s.rim];
}

/** The gifts that made this wave bigger. */
export function workingIn(w: Wave, gifts: Gifts, o: { thrownCell: number; board: readonly number[]; petals: readonly number[]; buds: readonly number[] }): string[] {
  const out: string[] = [];
  const on = (id: string, yes: boolean): void => {
    if (yes && lv(gifts, id)) out.push(id);
  };
  const kinds = new Set(w.popped.map((p) => p.v));
  const byFlower = w.popped.some((p) => NB[p.i]!.some((j) => o.board[j] === FLOWER));
  for (const v of kinds) on(`pw${v}`, true);
  on('p1', w.k > 1 && kinds.has(1));
  on('p4', kinds.has(4));
  on('p5', w.k === 1 && kinds.has(5));
  on('t1', w.k > 1);
  on('t2', w.sizes.some((s) => s >= 5));
  on('t4', w.k === 1 && w.popped.some((p) => p.i === o.thrownCell));
  on('f2', w.petalUp.length > 0);
  on('f5', byFlower);
  on('f3', w.petalUp.some((u) => u.to > CFG.cap));
  on('f6', w.petalUp.some((u) => u.to >= openAt(gifts) && u.to - u.up < openAt(gifts)));
  return out;
}

// ---------------------------------------------------------------- numbers

const cut = (x: number): string => (x >= 100 ? String(Math.floor(x)) : String(Math.floor(x * 10) / 10));
/** 1500000 -> 150まん */
export function short(n: number): string {
  if (n >= 1e12) return cut(n / 1e12) + 'ちょう';
  if (n >= 1e8) return cut(n / 1e8) + 'おく';
  if (n >= 1e4) return cut(n / 1e4) + 'まん';
  return Math.floor(n).toLocaleString('en-US');
}
/** A goal as a round word; never below the real one, so reaching the word is always enough. */
export function goalText(n: number): string {
  if (n < 1e4) return full(n);
  const unit = n >= 1e6 ? 1e4 : 1e3;
  return short(Math.ceil(n / unit) * unit);
}
/** 252870000 -> 2おく 5287まん: a score that can be read and told. */
export function spoken(n: number): string {
  const units: [number, string][] = [[1e12, 'ちょう'], [1e8, 'おく'], [1e4, 'まん']];
  const at = units.findIndex(([u]) => n >= u);
  if (at < 0) return Math.floor(n).toLocaleString('en-US');
  const [u, name] = units[at]!, next = units[at + 1], head = `${Math.floor(n / u)}${name}`;
  const rest = next ? Math.floor((n % u) / next[0]) : n < 1e6 ? Math.floor(n % u) : 0;
  return rest ? `${head} ${rest}${next ? next[1] : ''}` : head;
}
/** The big number: every digit as long as it can be read, then おく. */
export function full(n: number): string {
  return n < 1e9 ? Math.floor(n).toLocaleString('en-US') : short(n);
}
