import { describe, expect, it } from 'vitest';
import { QualityGovernor } from './quality';

/** Plays `seconds` with frame times that depend on the resolution. */
function play(cost: (dpr: number) => number, seconds: number): { dprs: number[]; q: QualityGovernor } {
  const dprs: number[] = [];
  let dpr = 2;
  const q = new QualityGovernor({ onChange: (d) => dprs.push((dpr = d)) });
  for (let t = 0; t < seconds * 1000; ) {
    const ms = cost(dpr);
    q.frame(ms);
    t += ms;
  }
  return { dprs, q };
}

describe('QualityGovernor', () => {
  it('leaves a phone alone that keeps up', () => {
    expect(play(() => 16.7, 20).dprs).toEqual([]);
  });

  it('steps down after two seconds, and only as far as needed', () => {
    const { dprs } = play((d) => (d > 1.5 ? 24 : 16.7), 20);
    expect(dprs).toEqual([1.5]);
  });

  it('does not react to a few slow frames', () => {
    let i = 0;
    expect(play(() => (++i % 40 === 0 ? 40 : 16.7), 20).dprs).toEqual([]);
  });

  it('is not fooled by the jitter of WebKit at a steady 60 fps, but sees 6 % missed frames', () => {
    const jitter = [15, 19, 15, 17, 18, 16];
    let i = 0;
    expect(play(() => jitter[i++ % 6]!, 20).dprs).toEqual([]);
    i = 0;
    expect(play((d) => (d === 2 && ++i % 16 === 0 ? 33.4 : 16.7), 10).dprs).toEqual([1.5]);
  });

  it('gives the full resolution back when pixels were not the problem', () => {
    const { dprs, q } = play(() => 33.3, 20); // low-power mode: 30 fps whatever we do
    expect(dprs).toEqual([1.5, 1.25, 1, 2]);
    expect(q.gaveUp).toBe(true);
  });

  it('reset() tries again', () => {
    const { q } = play((d) => (d > 1 ? 24 : 16.7), 20);
    expect(q.level).toBe(3);
    q.reset();
    expect(q.level).toBe(0);
  });
});
