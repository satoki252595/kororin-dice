import { describe, expect, it } from 'vitest';
import { mulberry32, rngInt, rngNext, rngPick, rngRange, rngState } from './rng';

// Reference implementation as published (bryc/code, PRNGs.md).
function reference(a: number): () => number {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('rng (mulberry32)', () => {
  it('matches the reference sequence', () => {
    for (const seed of [0, 1, 42, 123456789, 0xffffffff]) {
      const a = mulberry32(seed);
      const b = reference(seed);
      for (let i = 0; i < 1000; i++) expect(a()).toBe(b());
    }
  });

  it('is deterministic and serialisable as plain data', () => {
    const st = rngState(7);
    rngNext(st);
    rngNext(st);
    const copy = JSON.parse(JSON.stringify(st)) as typeof st;
    expect(rngNext(copy)).toBe(rngNext(st));
  });

  it('stays in range', () => {
    const st = rngState(99);
    for (let i = 0; i < 5000; i++) {
      const v = rngNext(st);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = rngInt(st, 6);
      expect(Number.isInteger(n) && n >= 0 && n < 6).toBe(true);
      const r = rngRange(st, -2, 3);
      expect(r >= -2 && r < 3).toBe(true);
    }
  });

  it('is roughly uniform', () => {
    const st = rngState(2024);
    const bins = new Array(10).fill(0) as number[];
    for (let i = 0; i < 100000; i++) bins[Math.floor(rngNext(st) * 10)]!++;
    for (const b of bins) expect(Math.abs(b - 10000)).toBeLessThan(500);
  });

  it('picks from arrays and rejects empty ones', () => {
    const st = rngState(3);
    expect(['a', 'b', 'c']).toContain(rngPick(st, ['a', 'b', 'c']));
    expect(() => rngPick(st, [])).toThrow();
  });
});
