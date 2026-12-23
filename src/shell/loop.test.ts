import { describe, expect, it } from 'vitest';
import { BulletTime, Loop } from './loop';

function makeLoop(extra: Partial<ConstructorParameters<typeof Loop>[0]> = {}) {
  const ticks: number[] = [];
  const alphas: number[] = [];
  const loop = new Loop({
    update: (_dt, tick) => ticks.push(tick),
    render: (alpha) => alphas.push(alpha),
    ...extra,
  });
  return { loop, ticks, alphas };
}

/** Drive `frames` frames of `ms` each; returns the last timestamp. */
function drive(loop: Loop, frames: number, ms: number, t0 = 0): number {
  let t = t0;
  for (let i = 0; i < frames; i++) loop.frame((t += ms));
  return t;
}

describe('Loop', () => {
  it('runs 60 ticks per second at 1x regardless of frame rate', () => {
    for (const ms of [1000 / 60, 1000 / 120, 1000 / 30]) {
      const { loop, ticks } = makeLoop();
      loop.frame(0);
      drive(loop, Math.round(1000 / ms), ms);
      expect(Math.abs(ticks.length - 60)).toBeLessThanOrEqual(1);
    }
  });

  it('always passes the fixed dt', () => {
    const dts: number[] = [];
    const loop = new Loop({ update: (dt) => dts.push(dt), render: () => undefined });
    loop.frame(0);
    drive(loop, 30, 23.7);
    expect(new Set(dts)).toEqual(new Set([1 / 60]));
  });

  it('speed 2 runs 2 ticks per 60 Hz frame; speed 16 runs 16', () => {
    const a = makeLoop();
    a.loop.setSpeed(2);
    a.loop.frame(0);
    drive(a.loop, 60, 1000 / 60);
    expect(a.ticks.length).toBe(120);
    const b = makeLoop();
    b.loop.setSpeed(16);
    b.loop.frame(0);
    drive(b.loop, 60, 1000 / 60);
    expect(b.ticks.length).toBe(960);
  });

  it('time scale 0.3 runs about 18 ticks per real second', () => {
    const { loop, ticks } = makeLoop();
    loop.setTimeScale(0.3);
    loop.frame(0);
    drive(loop, 60, 1000 / 60);
    expect(Math.abs(ticks.length - 18)).toBeLessThanOrEqual(1);
  });

  it('bounds catch-up after a long frame and drops the rest', () => {
    const { loop, ticks } = makeLoop({ maxCatchUp: 4 });
    loop.frame(0);
    loop.frame(200); // 12 ticks owed
    expect(ticks.length).toBe(5); // ceil(1 * 1) + 4
    expect(loop.droppedTicks).toBe(7);
    loop.frame(10_000); // clamped to 250 ms, still bounded
    expect(ticks.length).toBe(10);
  });

  it('pauses by reason and resumes only when all reasons are cleared', () => {
    const { loop, ticks, alphas } = makeLoop();
    loop.frame(0);
    loop.pause('menu');
    loop.pause('lifecycle');
    let t = drive(loop, 30, 1000 / 60);
    expect(ticks.length).toBe(0);
    expect(alphas.length).toBe(31); // frame(0) + 30: still renders while paused
    loop.resume('menu');
    t = drive(loop, 10, 1000 / 60, t);
    expect(ticks.length).toBe(0);
    loop.resume('lifecycle');
    loop.frame(t + 5000); // first frame after resume does not catch up the pause
    expect(ticks.length).toBe(0);
    drive(loop, 60, 1000 / 60, t + 5000);
    expect(Math.abs(ticks.length - 60)).toBeLessThanOrEqual(1);
  });

  it('step(n) runs exactly n ticks even while paused', () => {
    const { loop, ticks } = makeLoop();
    loop.pause('debug');
    expect(loop.step(5)).toBe(5);
    expect(ticks).toEqual([0, 1, 2, 3, 4]);
    loop.resumeAll();
    expect(loop.paused).toBe(false);
  });

  it('alpha stays in [0,1)', () => {
    const { loop, alphas } = makeLoop();
    loop.frame(0);
    drive(loop, 100, 7.3);
    for (const a of alphas) {
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    }
  });

  it('hit-stop holds the sim for its time, does not add up, and needs no catch-up', () => {
    const { loop, ticks } = makeLoop();
    loop.frame(0);
    let t = drive(loop, 6, 1000 / 60);
    expect(ticks.length).toBe(6);
    loop.hitStop(100);
    loop.hitStop(80);
    expect(loop.inHitStop).toBe(true);
    t = drive(loop, 6, 1000 / 60, t); // 100 ms
    expect(ticks.length).toBe(6);
    drive(loop, 6, 1000 / 60, t);
    expect(Math.abs(ticks.length - 12)).toBeLessThanOrEqual(1);
    expect(loop.inHitStop).toBe(false);
  });

  it('a tick can ask for hit-stop; the rest of that frame does not run', () => {
    const ticks: number[] = [];
    const loop: Loop = new Loop({
      update: (_dt, n) => {
        ticks.push(n);
        if (n === 2) loop.hitStop(50);
      },
      render: () => undefined,
    });
    loop.frame(0);
    loop.frame(83); // 4.98 ticks owed, the third asks for the stop
    expect(ticks).toEqual([0, 1, 2]);
  });

  it('alpha and cosmetic time hold still when frozen, and alpha survives a pause', () => {
    const seen: { a: number; v: number }[] = [];
    const loop = new Loop({ update: () => undefined, render: (a, i) => seen.push({ a, v: i.visualTime }) });
    loop.frame(0);
    loop.frame(25); // 1.5 ticks
    const a = seen.at(-1)!.a;
    expect(a).toBeCloseTo(0.5, 5);
    loop.pause('menu');
    loop.frame(60);
    expect(seen.at(-1)!.a).toBe(a);
    expect(seen.at(-1)!.v).toBeCloseTo(0.06, 5); // cosmetic time still runs behind a menu
    loop.freeze(true);
    loop.frame(500);
    expect(seen.at(-1)!.v).toBeCloseTo(0.06, 5);
    loop.freeze(false);
    expect(loop.pauseReasons).toEqual(['menu']);
  });

  it('start/stop use the injected raf', () => {
    const cbs: ((t: number) => void)[] = [];
    const { loop, ticks } = makeLoop({ raf: (cb) => cbs.push(cb), caf: () => undefined });
    loop.start();
    let t = 0;
    for (let i = 0; i < 61; i++) cbs.shift()?.((t += 1000 / 60) - 1000 / 60);
    expect(Math.abs(ticks.length - 60)).toBeLessThanOrEqual(1);
    loop.stop();
    const before = ticks.length;
    cbs.shift()?.(t + 100);
    expect(ticks.length).toBe(before);
  });
});

describe('BulletTime', () => {
  it('holds 0.3 for 2 s, then ramps to 1 over 0.25 s', () => {
    const b = new BulletTime();
    expect(b.value(0)).toBe(1);
    b.begin(1000);
    expect(b.value(1000)).toBe(0.3);
    expect(b.value(3000)).toBe(0.3);
    expect(b.value(3125)).toBeCloseTo(0.65, 5);
    expect(b.value(3250)).toBe(1);
    expect(b.value(9000)).toBe(1);
  });

  it('ramps back to 1 after release, with an optional faster ramp', () => {
    const b = new BulletTime();
    b.begin(0);
    b.end(500);
    expect(b.value(500)).toBeCloseTo(0.3, 5);
    expect(b.value(625)).toBeCloseTo(0.65, 5);
    expect(b.value(750)).toBe(1);
    b.begin(1000);
    b.end(1100, 100);
    expect(b.value(1150)).toBeCloseTo(0.65, 5);
    expect(b.value(1200)).toBe(1);
    expect(b.active).toBe(false);
  });
});
