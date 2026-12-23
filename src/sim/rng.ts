/**
 * rng: mulberry32, a tiny seeded 32-bit PRNG. Same sequence in every browser and in Node.
 *
 * Sims keep the state as plain data (`RngState`) inside their own state object and call
 * `rngNext(state)`, so saving, cloning and replaying the sim also saves the RNG.
 * Never use Math.random in simulation code.
 */

/** Plain-data RNG state; store it inside the sim state. */
export interface RngState {
  s: number;
}

export function rngState(seed: number): RngState {
  return { s: seed >>> 0 };
}

/** Next float in [0, 1). Advances `st` in place. */
export function rngNext(st: RngState): number {
  st.s = (st.s + 0x6d2b79f5) >>> 0;
  let t = st.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer in [0, n). */
export function rngInt(st: RngState, n: number): number {
  return Math.floor(rngNext(st) * n);
}

/** Float in [lo, hi). */
export function rngRange(st: RngState, lo: number, hi: number): number {
  return lo + (hi - lo) * rngNext(st);
}

/** One element of a non-empty array. */
export function rngPick<T>(st: RngState, items: readonly T[]): T {
  if (items.length === 0) throw new Error('rngPick: empty array');
  return items[rngInt(st, items.length)] as T;
}

/** Closure form, for code that does not need to save the RNG state. */
export function mulberry32(seed: number): () => number {
  const st = rngState(seed);
  return () => rngNext(st);
}
