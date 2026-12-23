/** What a gift is called on its card, and when its icon should jump because it just worked. */
import { SPECIES } from '../art/cast';
import { FLOWER, GIFT, lv, NB, openAt } from '../sim/core';
import type { Gifts, Wave } from '../sim/types';

/** The rules core has working names for the animals; the cards use the names of the cast. */
const CORE_NAMES = ['もも', 'うさ', 'ねこ', 'くま', 'そら', 'ふじ'];
export const NAMES: readonly string[] = SPECIES.map((s) => s.name);

export function giftText(id: string): string {
  const g = GIFT[id]!;
  return g.name.replace(new RegExp(CORE_NAMES.join('|'), 'g'), (w) => NAMES[CORE_NAMES.indexOf(w)]!);
}
/** The big sign on the icon ("×5", "+1"), read from the text so it can never disagree with it. */
export function giftSign(id: string): string {
  const t = GIFT[id]!.name;
  const times = /(\d+)ばい/.exec(t), plus = /\+(\d+)/.exec(t), n = /(\d+)/.exec(t);
  return times ? `×${times[1]}` : plus ? `+${plus[1]}` : n ? n[1]! : '';
}

/** Band colour of a card: the animal's own colour, or the colour of the family of gifts. */
export function giftColor(id: string): [string, string] {
  const g = GIFT[id]!;
  if (g.sp >= 0) return [SPECIES[g.sp]!.body, SPECIES[g.sp]!.rim];
  return g.cat === 'flower' ? ['#ffb3d6', '#f0558f'] : ['#8fdcff', '#2f9be0'];
}

/** A gift already owned that makes this one stronger: shown as a link on the card. */
export function partnerOf(id: string, order: readonly string[]): string | null {
  const g = GIFT[id]!;
  return order.find((o) => o !== id && (g.sp >= 0 ? GIFT[o]!.sp === g.sp : GIFT[o]!.sp < 0 && GIFT[o]!.cat === g.cat)) ?? null;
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
  on('f3', w.petalUp.some((u) => u.to > 9));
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
/** The big number: every digit as long as it can be read, then おく. */
export function full(n: number): string {
  return n < 1e9 ? Math.floor(n).toLocaleString('en-US') : short(n);
}
