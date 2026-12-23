import { describe, expect, it } from 'vitest';
import { FpsMeter } from './fps';

describe('FpsMeter', () => {
  it('reports 60 fps for steady 16.67 ms frames', () => {
    const m = new FpsMeter();
    for (let i = 0; i <= 120; i++) m.frame(i * (1000 / 60));
    const s = m.snapshot();
    expect(s.fps).toBeCloseTo(60, 1);
    expect(s.worst1pctMs).toBeCloseTo(16.67, 1);
    expect(s.frames).toBe(120);
  });

  it('rolling mean covers only the last second', () => {
    const m = new FpsMeter();
    let t = 0;
    // 2 s at 30 fps, then 1 s at 60 fps
    for (let i = 0; i < 60; i++) m.record(33.33, (t += 33.33));
    for (let i = 0; i < 60; i++) m.record(16.67, (t += 16.67));
    expect(m.snapshot().fps).toBeCloseTo(60, 0);
  });

  it('worst 1% is the 99th percentile frame time', () => {
    const m = new FpsMeter();
    let t = 0;
    for (let i = 0; i < 990; i++) m.record(16, (t += 16));
    for (let i = 0; i < 10; i++) m.record(50, (t += 50));
    const s = m.snapshot();
    expect(s.worst1pctMs).toBe(50);
    expect(s.maxMs).toBe(50);
    m.record(16, (t += 16));
    m.record(16, (t += 16));
    // 1002 frames: index 10 of the sorted list is a 16 ms frame
    expect(m.snapshot().worst1pctMs).toBe(16);
  });

  it('ignores gaps (hidden tab) and supports reset', () => {
    const m = new FpsMeter();
    m.frame(0);
    m.frame(16);
    m.frame(5000); // gap > 1 s: not a frame
    m.frame(5016);
    expect(m.snapshot().maxMs).toBe(16);
    m.gap();
    m.frame(5500);
    expect(m.snapshot().frames).toBe(2);
    m.reset();
    expect(m.snapshot().frames).toBe(0);
  });

  it('keeps a bounded window', () => {
    const m = new FpsMeter({ longWindow: 100 });
    let t = 0;
    for (let i = 0; i < 50; i++) m.record(100, (t += 100));
    for (let i = 0; i < 100; i++) m.record(16, (t += 16));
    expect(m.snapshot().maxMs).toBe(16);
    expect(m.snapshot().frames).toBe(100);
  });
});
