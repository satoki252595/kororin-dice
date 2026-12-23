import { describe, expect, it } from 'vitest';
import { COUNT, createDemo, onIsland, rightOf, rolled, ROLL_TICKS, step } from './demo';

describe('demo sim', () => {
  it('a die rolled four times the same way is where it was; top and bottom follow the pips', () => {
    expect(rightOf(1, 2)).toBe(3);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      let d: [number, number] = [1, 2];
      for (let i = 0; i < 4; i++) d = rolled(d[0], d[1], dx, dz);
      expect(d).toEqual([1, 2]);
    }
    expect(rolled(1, 2, 1, 0)).toEqual([4, 2]); // rolling right brings the left face up
    expect(rolled(1, 2, 0, 1)).toEqual([5, 1]); // rolling to the front brings the back face up
  });

  it('every tap rolls exactly one die by one cell, and no two dice share a cell', () => {
    const s = createDemo(7);
    for (let i = 0; i < 60; i++) {
      const before = s.dice.map((d) => [d.c, d.r]);
      step(s, [{ t: 'tap', c: i % 7, r: i % 8 }]);
      const moved = s.dice.filter((d, k) => d.c !== before[k]![0] || d.r !== before[k]![1]);
      expect(moved).toHaveLength(1);
      expect(new Set(s.dice.map((d) => `${d.c},${d.r}`)).size).toBe(COUNT);
      expect(s.dice.every((d) => onIsland(d.c, d.r))).toBe(true);
      for (let k = 0; k < ROLL_TICKS; k++) step(s);
      expect(s.dice.every((d) => !d.roll)).toBe(true);
    }
    expect(s.rolls).toBe(60);
  });

  it('is a function of seed and commands', () => {
    const run = (seed: number): string => {
      const s = createDemo(seed, 2);
      for (let i = 0; i < 300; i++) step(s, i % 13 ? [] : [{ t: 'tap', c: 3, r: 4 }]);
      return JSON.stringify(s);
    };
    expect(run(3)).toBe(run(3));
    expect(run(3)).not.toBe(run(4));
  });
});
