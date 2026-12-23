import { describe, expect, it } from 'vitest';
import { GridScheduler } from './grid';

function fakeClock(start = 0) {
  const c = { t: start };
  return { c, clock: () => c.t };
}

describe('GridScheduler', () => {
  it('announces 16th steps at exact times inside the look-ahead window', () => {
    const { c, clock } = fakeClock(10);
    const g = new GridScheduler(clock, { bpm: 120, lookAhead: 0.1 }); // 16th = 0.125 s
    const seen: [number, number][] = [];
    g.onStep((s, t) => seen.push([s, t]));
    g.start(10);
    g.pump();
    expect(seen).toEqual([[0, 10]]);
    c.t = 10.2;
    g.pump();
    expect(seen.map((x) => x[0])).toEqual([0, 1, 2]);
    expect(seen[2]![1]).toBeCloseTo(10.25, 9);
    // 4 seconds later: 32 more steps, none missing, none doubled
    for (let i = 0; i < 160; i++) {
      c.t += 0.025;
      g.pump();
    }
    const steps = seen.map((x) => x[0]);
    expect(steps).toEqual(steps.map((_, i) => i));
    for (const [s, t] of seen) expect(t).toBeCloseTo(10 + s * 0.125, 9);
  });

  it('skips silently (no burst) after a main-thread stall', () => {
    const { c, clock } = fakeClock(0);
    const g = new GridScheduler(clock, { bpm: 120, lookAhead: 0.1 });
    let calls = 0;
    g.onStep(() => calls++);
    g.start(0);
    g.pump();
    c.t = 2; // 2 s stall
    const n = g.pump();
    expect(n).toBeLessThanOrEqual(2);
    expect(calls).toBeLessThanOrEqual(3);
    expect(g.step).toBeGreaterThanOrEqual(16);
  });

  it('nextGridTime snaps to the next 16th, optionally with a max slip', () => {
    const { c, clock } = fakeClock(0);
    const g = new GridScheduler(clock, { bpm: 120 }); // 16th = 0.125
    expect(g.nextGridTime()).toBe(0); // not started: play now
    g.start(1);
    g.pump();
    c.t = 1.01;
    expect(g.nextGridTime()).toBeCloseTo(1.125, 9);
    expect(g.nextGridTime({ after: 1.25 })).toBeCloseTo(1.25, 9); // already on a line
    expect(g.nextGridTime({ maxSlip: 0.06 })).toBeCloseTo(1.01, 9); // 115 ms away: play now
    c.t = 1.1;
    expect(g.nextGridTime({ maxSlip: 0.06 })).toBeCloseTo(1.125, 9);
    expect(g.nextGridTime({ division: 8 })).toBeCloseTo(1.125, 9); // 32nds
    c.t = 1.13;
    expect(g.nextGridTime({ division: 8 })).toBeCloseTo(1.1875, 9);
    // before the first step (t < start) it still lands on the grid
    expect(g.nextGridTime({ after: 0.9 })).toBeCloseTo(1.0, 9);
  });
});
