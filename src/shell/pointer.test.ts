import { describe, expect, it } from 'vitest';
import { GestureTracker, type GestureEvent } from './pointer';

const W = 375;
const types = (evs: GestureEvent[]) => evs.map((e) => e.type);

describe('GestureTracker', () => {
  it('a press that moves 8 px or less is a tap, however long it lasts', () => {
    const g = new GestureTracker();
    expect(types(g.down(1, 100, 100, 0, W))).toEqual(['down']);
    expect(g.move(1, 105, 106)).toEqual([]); // 7.8 px
    expect(types(g.up(1, 104, 104))).toEqual(['tap']);
    expect(g.active).toBe(false);
  });

  it('moving past the threshold starts a drag', () => {
    const g = new GestureTracker();
    g.down(1, 100, 100, 0, W);
    const evs = g.move(1, 109, 100);
    expect(types(evs)).toEqual(['dragstart', 'dragmove']);
    expect(evs[0]).toMatchObject({ x: 109, y: 100, startX: 100, startY: 100 });
    expect(types(g.move(1, 150, 120))).toEqual(['dragmove']);
    expect(types(g.up(1, 160, 130))).toEqual(['dragend']);
  });

  it('a fast flick released beyond the threshold is a drag, not a tap', () => {
    const g = new GestureTracker();
    g.down(1, 100, 100, 0, W);
    expect(types(g.up(1, 140, 100))).toEqual(['dragstart', 'dragend']);
  });

  it('a press in the left or right 16 px band can tap but never drag', () => {
    const g = new GestureTracker();
    expect(g.down(1, 10, 300, 0, W)[0]).toMatchObject({ edge: true });
    expect(types(g.up(1, 12, 302))).toEqual(['tap']);

    g.down(2, 8, 300, 0, W);
    const evs = g.move(2, 120, 300);
    expect(evs).toEqual([{ type: 'cancel', reason: 'edge', wasDragging: false }]);
    expect(g.move(2, 200, 300)).toEqual([]);
    expect(g.up(2, 200, 300)).toEqual([]);

    g.down(3, W - 5, 300, 0, W);
    expect(types(g.move(3, W - 100, 300))).toEqual(['cancel']);
    g.up(3, W - 100, 300);
  });

  it('the band is measured from the visible page, not the canvas', () => {
    const g = new GestureTracker();
    // wide window 1280 px: x = 20 is outside the band
    expect(g.down(1, 20, 300, 0, 1280)[0]).toMatchObject({ edge: false });
    g.cancel(1);
    // visual viewport offset 100: x = 110 is inside the band
    expect(g.down(2, 110, 300, 100, 375)[0]).toMatchObject({ edge: true });
  });

  it('x = 16 is outside the band, x = 15.9 inside', () => {
    const g = new GestureTracker();
    expect(g.down(1, 16, 0, 0, W)[0]).toMatchObject({ edge: false });
    g.cancel(1);
    expect(g.down(2, 15.9, 0, 0, W)[0]).toMatchObject({ edge: true });
  });

  it('ignores a second pointer while one is active', () => {
    const g = new GestureTracker();
    g.down(1, 100, 100, 0, W);
    expect(g.down(2, 200, 200, 0, W)).toEqual([]);
    expect(g.move(2, 300, 300)).toEqual([]);
    expect(g.up(2, 300, 300)).toEqual([]);
    expect(types(g.up(1, 100, 100))).toEqual(['tap']);
  });

  it('pointercancel reports whether a drag was in progress', () => {
    const g = new GestureTracker();
    g.down(1, 100, 100, 0, W);
    g.move(1, 150, 100);
    expect(g.cancel(1)).toEqual([{ type: 'cancel', reason: 'cancel', wasDragging: true }]);
    expect(g.cancel(1)).toEqual([]);
  });

  it('custom threshold and band', () => {
    const g = new GestureTracker({ threshold: 20, edgeBand: 30 });
    expect(g.down(1, 25, 0, 0, W)[0]).toMatchObject({ edge: true });
    g.cancel(1);
    g.down(2, 100, 100, 0, W);
    expect(g.move(2, 115, 100)).toEqual([]);
    expect(types(g.move(2, 121, 100))).toEqual(['dragstart', 'dragmove']);
  });
});
