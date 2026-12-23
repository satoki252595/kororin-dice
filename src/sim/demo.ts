/**
 * demo sim: 45 dice on an island of 7 x 8 cells without corners; a tap makes the nearest die that
 * has room roll 90 degrees onto a free neighbour cell. It is NOT the game, only something that
 * moves by the rules a sim has to follow here: plain data, fixed ticks, commands in, events
 * out, all chance from the seeded generator.
 *
 * Orientation of a die = the numbers on its `top` and on its `front` (towards the camera, +z).
 * The rest follows: opposite faces add up to 7, and `rightOf` gives the +x face.
 */
import { rngInt, rngState, type RngState } from './rng.ts';

export const COLS = 7;
export const ROWS = 8;
export const COUNT = 45;
export const ROLL_TICKS = 17;

export interface Roll {
  dx: number;
  dz: number;
  /** Ticks since the roll began. */
  t: number;
  fromC: number;
  fromR: number;
  fromTop: number;
  fromFront: number;
}

export interface Die {
  c: number;
  r: number;
  top: number;
  front: number;
  kind: number;
  roll: Roll | null;
}

/** A tap at a place on the board, in cells (0,0 = centre of the first cell). */
export type Command = { t: 'tap'; c: number; r: number };

export type Event = { t: 'roll'; die: number; chain: number } | { t: 'land'; die: number; c: number; r: number; top: number; chain: number };

export interface DemoState {
  seed: number;
  stage: number;
  tick: number;
  rng: RngState;
  dice: Die[];
  rolls: number;
  chain: number;
  chainLeft: number;
  /** 0..1, rises with every roll and cools down; the demo's music follows it. */
  heat: number;
  events: Event[];
}

/** The unit vector a face number points along on an unturned die (1 up, 2 front, 3 right). */
export const FACE_DIR: Record<number, readonly [number, number, number]> = { 1: [0, 1, 0], 6: [0, -1, 0], 2: [0, 0, 1], 5: [0, 0, -1], 3: [1, 0, 0], 4: [-1, 0, 0] };

export function rightOf(top: number, front: number): number {
  const a = FACE_DIR[top]!;
  const b = FACE_DIR[front]!;
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  const z = a[0] * b[1] - a[1] * b[0];
  return x ? (x > 0 ? 3 : 4) : y ? (y > 0 ? 1 : 6) : z > 0 ? 2 : 5;
}

/** Top and front after rolling one cell towards (dx, dz). */
export function rolled(top: number, front: number, dx: number, dz: number): [number, number] {
  if (dx > 0) return [7 - rightOf(top, front), front];
  if (dx < 0) return [rightOf(top, front), front];
  return dz > 0 ? [7 - front, top] : [front, 7 - top];
}

export const onIsland = (c: number, r: number): boolean => c >= 0 && r >= 0 && c < COLS && r < ROWS && !((c === 0 || c === COLS - 1) && (r === 0 || r === ROWS - 1));

export function createDemo(seed: number, stage = 1): DemoState {
  const rng = rngState(seed * 31 + stage);
  const cells: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (onIsland(c, r)) cells.push([c, r]);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = rngInt(rng, i + 1);
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  const dice = cells.slice(0, COUNT).map(([c, r]): Die => {
    let die: [number, number] = [1, 2];
    for (let k = 0; k < 6; k++) die = rolled(die[0], die[1], ...DIRS[rngInt(rng, 4)]!);
    return { c, r, top: die[0], front: die[1], kind: rngInt(rng, 5), roll: null };
  });
  return { seed, stage, tick: 0, rng, dice, rolls: 0, chain: 0, chainLeft: 0, heat: 0, events: [] };
}

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function step(s: DemoState, cmds: readonly Command[] = []): void {
  s.events = [];
  s.tick++;
  if (s.chainLeft > 0 && --s.chainLeft === 0) s.chain = 0;
  s.heat = Math.max(0, s.heat - 0.1 / 60);
  s.dice.forEach((d, i) => {
    if (!d.roll || ++d.roll.t < ROLL_TICKS) return;
    d.roll = null;
    s.events.push({ t: 'land', die: i, c: d.c, r: d.r, top: d.top, chain: s.chain });
  });
  for (const cmd of cmds) tap(s, cmd);
}

function tap(s: DemoState, cmd: Command): void {
  const taken = new Set(s.dice.map((d) => d.r * COLS + d.c));
  let best = -1;
  let bestD = Infinity;
  let dirs: (readonly [number, number])[] = [];
  s.dice.forEach((d, i) => {
    if (d.roll) return;
    const dist = Math.hypot(d.c - cmd.c, d.r - cmd.r);
    if (dist >= bestD) return;
    const free = DIRS.filter(([dx, dz]) => onIsland(d.c + dx, d.r + dz) && !taken.has((d.r + dz) * COLS + d.c + dx));
    if (!free.length) return;
    best = i;
    bestD = dist;
    dirs = free;
  });
  const d = s.dice[best];
  if (!d) return;
  const [dx, dz] = dirs[rngInt(s.rng, dirs.length)]!;
  d.roll = { dx, dz, t: 0, fromC: d.c, fromR: d.r, fromTop: d.top, fromFront: d.front };
  [d.top, d.front] = rolled(d.top, d.front, dx, dz);
  d.c += dx;
  d.r += dz;
  s.rolls++;
  s.events.push({ t: 'roll', die: best, chain: s.chain });
  s.chain++;
  s.chainLeft = 80;
  s.heat = Math.min(1, s.heat + 0.13);
}
