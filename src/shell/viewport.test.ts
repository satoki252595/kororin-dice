import { describe, expect, it } from 'vitest';
import { sameRect, solveGameRect, type ViewportInput } from './viewport';

const noSafe = { top: 0, right: 0, bottom: 0, left: 0 };
const v = (o: Partial<ViewportInput>): ViewportInput => ({
  width: 375,
  height: 549,
  offsetLeft: 0,
  offsetTop: 0,
  safe: noSafe,
  devicePixelRatio: 3,
  ...o,
});

describe('solveGameRect', () => {
  it('fills the smallest iPhone page exactly, dpr capped at 2', () => {
    const r = solveGameRect(v({}));
    expect([r.x, r.y, r.width, r.height]).toEqual([0, 0, 375, 549]);
    expect(r.dpr).toBe(2);
    expect([r.pixelWidth, r.pixelHeight]).toEqual([750, 1098]);
  });

  it.each([
    [402, 714],
    [440, 796],
  ])('fills %ix%i', (w, h) => {
    const r = solveGameRect(v({ width: w, height: h }));
    expect([r.x, r.y, r.width, r.height]).toEqual([0, 0, w, h]);
  });

  it('centres a 480 px column on wide windows', () => {
    const r = solveGameRect(v({ width: 1280, height: 800, devicePixelRatio: 1 }));
    expect(r.width).toBe(480);
    expect(r.x).toBe(400);
    expect(r.height).toBe(800);
    expect(r.dpr).toBe(1);
    expect(r.pixelWidth).toBe(480);
  });

  it('the world covers the notch and the home bar; the HUD box does not', () => {
    const r = solveGameRect(v({ width: 430, height: 932, safe: { top: 59, right: 0, bottom: 34, left: 0 } }));
    expect([r.x, r.y, r.width, r.height]).toEqual([0, 0, 430, 932]);
    expect(r.hud).toEqual({ x: 0, y: 59, width: 430, height: 839 });
  });

  it('landscape: a centred column; side insets count only where they reach into it', () => {
    const r = solveGameRect(v({ width: 932, height: 430, safe: { top: 0, right: 59, bottom: 21, left: 59 } }));
    expect([r.x, r.width, r.height]).toEqual([226, 480, 430]);
    expect(r.hud).toEqual({ x: 0, y: 0, width: 480, height: 409 });
    const n = solveGameRect(v({ width: 500, height: 300, safe: { top: 0, right: 30, bottom: 0, left: 30 } }));
    expect(n.hud).toEqual({ x: 20, y: 0, width: 440, height: 300 });
  });

  it('follows the visual viewport offset', () => {
    const r = solveGameRect(v({ offsetTop: 120, height: 300 }));
    expect(r.y).toBe(120);
    expect(r.height).toBe(300);
  });

  it('keeps fractional CSS sizes and rounds the backing store', () => {
    const r = solveGameRect(v({ height: 548.6667 }));
    expect(r.height).toBeCloseTo(548.6667, 4);
    expect(r.pixelHeight).toBe(1097);
  });

  it('survives junk input', () => {
    const r = solveGameRect(v({ width: NaN, height: -5, devicePixelRatio: 0, safe: { top: -1, right: NaN, bottom: 0, left: 0 } }));
    expect(r.width).toBe(0);
    expect(r.height).toBe(0);
    expect(r.dpr).toBe(1);
    expect(r.pixelWidth).toBe(1);
    expect(r.safe.top).toBe(0);
  });

  it('options change the cap and the column', () => {
    const r = solveGameRect(v({ width: 800, devicePixelRatio: 3 }), { maxWidth: 600, maxDpr: 3 });
    expect(r.width).toBe(600);
    expect(r.dpr).toBe(3);
  });

  it('sameRect detects changes', () => {
    const a = solveGameRect(v({}));
    expect(sameRect(a, solveGameRect(v({})))).toBe(true);
    expect(sameRect(a, solveGameRect(v({ height: 550 })))).toBe(false);
    expect(sameRect(null, a)).toBe(false);
  });
});
