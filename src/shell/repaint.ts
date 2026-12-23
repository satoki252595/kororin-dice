/**
 * repaint: canvases that can paint themselves again.
 *
 * WebKit can drop the content of 2D canvases (its GPU process dies when audio starts with no
 * audio device, or under memory pressure): sprite atlases and textures then go blank or black.
 * So every canvas used as a texture is made through `paintedCanvas()`, which keeps its paint
 * function and a PROBE pixel the painter always inks. The probes are read at fixed times after
 * the moments that can drop a canvas (`look()`), and every 5 s while playing; never per frame.
 * Only what is lost is painted and uploaded again.
 *
 *   const atlas = repaints.paintedCanvas('atlas', 1024, 1024, paintAtlas, [32, 32], () => upload());
 *   repaints.look();   // after the start, an audio unlock, coming back, a restored context
 */

export type PaintFn = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => void;

interface Entry {
  name: string;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  paint: PaintFn;
  probe: readonly [number, number];
  onRepaint: () => void;
  repaints: number;
  lastRepaint: number;
}

/** When to look after a trigger, ms. */
const LOOKS = [500, 1500, 3000, 6000];
/** Repaints of one canvas in a row before it is left alone for `COOL_MS`. */
const CAP = 2;
const COOL_MS = 10_000;

export class Repaints {
  /** How many canvases were repaired since the page loaded (telemetry, debug). */
  heals = 0;
  private readonly live = new Map<string, Entry>();
  private readonly timers = new Set<number>();
  private slow = 0;

  /**
   * A canvas of `w` x `h` painted by `paint`. `probe` is a pixel that is opaque once painted.
   * `onRepaint` runs after a repair: upload the texture again (three.js: `tex.needsUpdate = true`).
   */
  paintedCanvas(
    name: string,
    w: number,
    h: number,
    paint: PaintFn,
    probe: readonly [number, number],
    onRepaint: () => void,
  ): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    // willReadFrequently keeps the pixels in CPU memory where the browser honours it: probing is
    // cheap and there is less for the GPU process to lose.
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D is not available');
    const e: Entry = { name, canvas, ctx, paint, probe, onRepaint, repaints: 0, lastRepaint: -Infinity };
    this.live.set(name, e);
    paint(ctx, canvas);
    return canvas;
  }

  release(name: string): void {
    this.live.delete(name);
  }

  /** Look at every canvas at 0.5, 1.5, 3 and 6 s from now. Cheap to call often. */
  look(): void {
    if (this.timers.size > 12) return;
    for (const ms of LOOKS) {
      const t = window.setTimeout(() => {
        this.timers.delete(t);
        this.check();
      }, ms);
      this.timers.add(t);
    }
  }

  /** Also look every 5 s (call once when play starts). */
  watch(): void {
    if (!this.slow) this.slow = window.setInterval(() => this.check(), 5000);
  }

  lost(): string[] {
    return [...this.live.values()].filter((e) => isLost(e)).map((e) => e.name);
  }

  /** Repair what is lost now. Returns the repaired names. */
  check(): string[] {
    const now = performance.now();
    const done: string[] = [];
    for (const e of this.live.values()) {
      if (!isLost(e)) {
        e.repaints = 0;
        continue;
      }
      if (e.repaints >= CAP && now - e.lastRepaint < COOL_MS) continue;
      e.repaints++;
      e.lastRepaint = now;
      try {
        clear(e);
        e.paint(e.ctx, e.canvas);
        e.onRepaint();
        this.heals++;
        done.push(e.name);
      } catch {
        /* tried again at a later look */
      }
    }
    return done;
  }

  /** After a restored WebGL context: every texture must be uploaded again, lost or not. */
  uploadAll(): void {
    this.check();
    for (const e of this.live.values()) e.onRepaint();
  }

  /** Debug: do what WebKit does, empty every canvas and upload the emptiness. */
  blankAll(): number {
    for (const e of this.live.values()) {
      clear(e);
      e.onRepaint();
    }
    return this.live.size;
  }
}

function isLost(e: Entry): boolean {
  try {
    return e.ctx.getImageData(e.probe[0], e.probe[1], 1, 1).data[3] === 0;
  } catch {
    return false; // cannot be read: unknown, not lost
  }
}

function clear(e: Entry): void {
  e.ctx.setTransform(1, 0, 0, 1, 0, 0);
  e.ctx.globalAlpha = 1;
  e.ctx.globalCompositeOperation = 'source-over';
  e.ctx.clearRect(0, 0, e.canvas.width, e.canvas.height);
}
