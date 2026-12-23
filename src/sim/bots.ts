/**
 * bots: what tools/bots/run.mjs plays. Export `policies` and `playOne`; everything else here
 * belongs to the demo and is replaced with the game.
 *
 * `playOne` must be a pure function of its arguments: the runner spreads games over processes
 * and checks that the split does not change the result. Return plain numbers (or booleans) only.
 */
import { COLS, createDemo, ROWS, step, type Command, type DemoState } from './demo.ts';
import { rngNext, rngState, type RngState } from './rng.ts';

export type Metrics = Record<string, number>;

type Policy = (s: DemoState, r: RngState) => Command[];

const anywhere = (r: RngState): Command => ({ t: 'tap', c: rngNext(r) * COLS, r: rngNext(r) * ROWS });
const policies_: Record<string, Policy> = {
  /** Does nothing: the floor every other number is compared with. */
  idle: () => [],
  /** Taps anywhere, once a second. */
  random: (s, r) => (s.tick % 60 === 0 ? [anywhere(r)] : []),
  /** Taps as fast as a child does, four times a second. */
  eager: (s, r) => (s.tick % 15 === 0 ? [anywhere(r)] : []),
};

export const policies: string[] = Object.keys(policies_);

const SECONDS = 20;

export function playOne(policy: string, stage: number, seed: number): Metrics {
  const p = policies_[policy];
  if (!p) throw new Error(`no such policy: ${policy}`);
  const s = createDemo(seed, stage);
  const r = rngState(seed ^ 0x5bd1e995);
  let bestChain = 0;
  let hot = 0;
  for (let i = 0; i < SECONDS * 60; i++) {
    step(s, p(s, r));
    bestChain = Math.max(bestChain, s.chain);
    if (s.heat > 0.6) hot++;
  }
  const pips = s.dice.reduce((a, d) => a + d.top, 0) / s.dice.length;
  return { rolls: s.rolls, bestChain, hotShare: hot / (SECONDS * 60), pips };
}
