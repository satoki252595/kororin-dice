/**
 * fps: frame-time meter.
 *
 * - `fps` / `meanMs`: rolling mean over the last 1 second of frames.
 * - `worst1pctMs`: the 99th-percentile frame time (the "worst 1%") over the last
 *   `longWindow` frames (default 3600, about 60 s at 60 fps) since the last `reset()`.
 *   Call `reset()` at the start of the busiest wave to measure just that wave.
 *
 * Feed it one timestamp per requestAnimationFrame (the Loop does this for you).
 * Gaps longer than `gapMs` (tab hidden, paused debugger) are not counted as frames.
 */

export interface FpsSnapshot {
  /** Frames per second, mean over the last 1 s. */
  fps: number;
  /** Mean frame time over the last 1 s, ms. */
  meanMs: number;
  /** 99th-percentile frame time over the long window, ms. */
  worst1pctMs: number;
  /** 95th-percentile frame time over the last 2 s, ms (what the quality step-down looks at). */
  p95Ms: number;
  /** Longest frame in the long window, ms. */
  maxMs: number;
  /** Frames in the long window. */
  frames: number;
}

export interface FpsOptions {
  longWindow?: number;
  gapMs?: number;
}

export class FpsMeter {
  private readonly durs: Float64Array;
  private readonly ends: Float64Array;
  private head = 0;
  private count = 0;
  private last = -1;
  private readonly gapMs: number;

  constructor(opts: FpsOptions = {}) {
    const n = Math.max(60, opts.longWindow ?? 3600);
    this.durs = new Float64Array(n);
    this.ends = new Float64Array(n);
    this.gapMs = opts.gapMs ?? 1000;
  }

  /** Call once per animation frame with its timestamp (ms). */
  frame(nowMs: number): void {
    if (this.last >= 0) {
      const dt = nowMs - this.last;
      if (dt > 0 && dt <= this.gapMs) this.record(dt, nowMs);
    }
    this.last = nowMs;
  }

  /** Record one frame duration directly (used by tests and by `frame`). */
  record(dtMs: number, endMs: number): void {
    this.durs[this.head] = dtMs;
    this.ends[this.head] = endMs;
    this.head = (this.head + 1) % this.durs.length;
    if (this.count < this.durs.length) this.count++;
  }

  /** Forget the previous timestamp so the next frame does not count a pause as a long frame. */
  gap(): void {
    this.last = -1;
  }

  /** Drop all samples. */
  reset(): void {
    this.head = 0;
    this.count = 0;
    this.last = -1;
  }

  /** 95th-percentile frame time of the last `windowMs`; 0 until that much time was recorded. */
  p95(windowMs = 2000): number {
    const n = this.count;
    const cap = this.durs.length;
    const w: number[] = [];
    let total = 0;
    for (let i = 0; i < n && total < windowMs; i++) {
      const d = this.durs[(this.head - 1 - i + 2 * cap) % cap] as number;
      w.push(d);
      total += d;
    }
    if (total < windowMs) return 0;
    w.sort((a, b) => a - b);
    return w[Math.min(w.length - 1, Math.ceil(w.length * 0.95) - 1)] as number;
  }

  snapshot(): FpsSnapshot {
    const n = this.count;
    const cap = this.durs.length;
    if (n === 0) return { fps: 0, meanMs: 0, worst1pctMs: 0, p95Ms: 0, maxMs: 0, frames: 0 };
    const newest = (this.head - 1 + cap) % cap;
    const tEnd = this.ends[newest] as number;
    let sum = 0;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const idx = (newest - i + cap) % cap;
      if (tEnd - (this.ends[idx] as number) >= 1000) break;
      sum += this.durs[idx] as number;
      k++;
    }
    // Valid samples are always indices 0..n-1 (before the ring wraps n < cap, after it n === cap).
    const sorted = Array.from(this.durs.subarray(0, n));
    sorted.sort((a, b) => b - a);
    // The slowest 1% of frames (at least one): report the fastest of them.
    const idx99 = Math.max(0, Math.ceil(n * 0.01) - 1);
    const meanMs = k > 0 ? sum / k : 0;
    return {
      fps: meanMs > 0 ? 1000 / meanMs : 0,
      meanMs,
      worst1pctMs: sorted[Math.min(idx99, n - 1)] ?? 0,
      p95Ms: this.p95(),
      maxMs: sorted[0] ?? 0,
      frames: n,
    };
  }
}
