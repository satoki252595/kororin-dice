/**
 * A gift must be seen working: besides its icon on the shelf, the creatures it is about do
 * something of their own. One small act per gift; the director calls them at the right moment.
 */
import { SPECIES } from '../art/cast';
import { FLOWER, lv, NB } from '../sim/core';
import type { Gifts, Wave } from '../sim/types';
import type { View } from './view';

const FIRE = ['#ff8d2e', '#ffd23a', '#ff5a5a', '#ffffff'], GOLD = ['#fff36b', '#ffd23a', '#ffffff'];

/** While the family still swells: ぶう who hug lean towards each other. */
export function beforePop(view: View, w: Wave, gifts: Gifts): void {
  const pigs = w.popped.filter((p) => p.v === 3);
  if (!lv(gifts, 'p3') || pigs.length < 4) return;
  const at = middle(view, pigs);
  for (const p of pigs) view.lean(p.i, at.x, at.z);
  view.parts.burst('heart', at.x, 1.1, at.z, { n: 9, speed: 1.6, up: 4, size: 0.42, life: 0.9, gravity: 2, colors: ['#ff4d8d', '#ff86c0', '#ffffff'] });
}

/** With the pop itself. `at` is the middle of everything that pops. */
export function withPop(view: View, w: Wave, gifts: Gifts, o: { board: readonly number[]; thrown: number; at: { x: number; z: number } }): void {
  const cells = view.layout.cells, parts = view.parts;
  let signs = 0, crowned = 0;
  for (const p of w.popped) {
    const c = cells[p.i]!, level = lv(gifts, `pw${p.v}`);
    // powered animals throw their sign into the air
    if (level && signs++ < 6) parts.burst(level > 1 ? 'x2' : 'x1', c.x, 1, c.z, { n: 1, speed: 0.6, up: 6, size: 0.62, life: 0.85, gravity: 9, colors: ['#ffffff'], upright: true });
    if (p.v === 1 && w.k > 1 && lv(gifts, 'p1')) {
      view.leap(p.i);
      view.rings.wave(c.x, c.z, 1.2, '#8dff7a', 0.45);
    }
    if (p.v === 4 && lv(gifts, 'p4') && crowned < 5) view.toCrown(4, c.x, c.z, 0.05 * crowned++);
    if (lv(gifts, 'f5') && NB[p.i]!.some((j) => o.board[j] === FLOWER)) parts.burst('petal', c.x, 0.6, c.z, { n: 4, speed: 2.4, up: 5, size: 0.3, life: 0.8, gravity: 6, colors: ['#ff5fa8', '#ffd21f', '#ffffff'] });
  }
  if (w.k > 1 && lv(gifts, 't1')) for (let i = 0; i < 3; i++) view.rings.wave(o.at.x, o.at.z, 1.4 + i * 0.7, i % 2 ? '#ffffff' : '#8fdcff', 0.5, i * 0.07);
  if (lv(gifts, 't2') && w.sizes.some((s) => s >= 5)) {
    parts.burst('star', o.at.x, 1, o.at.z, { n: 16, speed: 4.5, up: 7, size: 0.5, life: 0.9, colors: GOLD });
    view.rings.wave(o.at.x, o.at.z, 2.8, '#ffd21f', 0.55);
  }
  if (w.ryu >= 0) {
    const c = cells[w.ryu]!;
    parts.burst('spark', c.x, 0.8, c.z, { n: 18, speed: 5, up: 3, size: 0.6, life: 0.6, gravity: 1, colors: FIRE });
    for (let i = 0; i < 3; i++) view.rings.wave(c.x, c.z, 1.5 + i * 0.3, FIRE[i]!, 0.55, i * 0.06);
  }
}

/** The thrown die has landed. */
export function onLand(view: View, v: number, cell: number, gifts: Gifts, first: boolean): string[] {
  const c = view.layout.cells[cell]!, out: string[] = [];
  if (lv(gifts, 't4')) {
    // two little helpers jump out of it: it counts as three
    view.mini(v, c.x, c.z, 2, 0.6);
    view.parts.burst('spark', c.x, 0.9, c.z, { n: 6, speed: 2, up: 3, size: 0.4, life: 0.5, gravity: 3, colors: ['#ffffff', SPECIES[v]!.rim] });
  }
  if (first && lv(gifts, 't3')) {
    out.push('t3');
    view.parts.burst('spark', c.x, 0.5, c.z, { n: 22, speed: 6, up: 5, size: 0.6, life: 0.6, gravity: 4, colors: FIRE });
    view.rings.wave(c.x, c.z, 3, '#ff8d2e', 0.5);
  }
  return out;
}

/** The kitten brings a die back to the tray. */
export function kitten(view: View, from: { x: number; z: number }, slot: number, onArrive: () => void): void {
  view.toHand(2, from.x, from.z, slot, onArrive);
}

/** Where the last creatures of a species popped in this throw. */
export function lastOf(view: View, waves: readonly Wave[], v: number): { x: number; z: number } {
  for (let k = waves.length - 1; k >= 0; k--) {
    const some = waves[k]!.popped.filter((p) => p.v === v);
    if (some.length) return middle(view, some);
  }
  return { x: 0, z: 0 };
}
function middle(view: View, list: readonly { i: number }[]): { x: number; z: number } {
  let x = 0, z = 0;
  for (const p of list) {
    x += view.layout.cells[p.i]!.x / list.length;
    z += view.layout.cells[p.i]!.z / list.length;
  }
  return { x, z };
}
