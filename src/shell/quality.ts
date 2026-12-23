/**
 * quality: dynamic resolution. When the 95th-percentile frame time of the last two seconds is
 * over 17.5 ms the canvas resolution goes down one step (2 -> 1.5 -> 1.25 -> 1), then the
 * window starts again. It never goes up by itself during play (that would make it flicker
 * between two steps); call `reset()` on a safe screen to try full resolution again.
 *
 * WebKit's frame times jitter by 2 ms at a steady 60 fps, which alone lifts the p95 to 19 ms. So
 * the mean must be over 17 ms as well: it is as soon as 5 % of the frames are really missed.
 *
 * If even the lowest step is no faster than the first one, the pixels were not the problem
 * (low-power mode caps Safari at 30 fps, or the CPU is the limit): the full resolution comes
 * back and stays, so the game is not blurry for nothing.
 */

const MEAN_LIMIT_MS = 17;
export const DPR_STEPS = [2, 1.5, 1.25, 1] as const;

export interface QualityOptions {
  steps?: readonly number[];
  limitMs?: number;
  windowMs?: number;
  /** Called with the new resolution cap; usually `viewport.setMaxDpr`. */
  onChange: (dpr: number) => void;
}

export class QualityGovernor {
  readonly steps: readonly number[];
  /** Index into `steps`; 0 = full resolution. */
  level = 0;
  /** True once lower resolution was shown not to help. */
  gaveUp = false;
  private readonly limitMs: number;
  private readonly windowMs: number;
  private readonly onChange: (dpr: number) => void;
  private durs: number[] = [];
  private total = 0;
  private firstP95 = 0;

  constructor(opts: QualityOptions) {
    this.steps = opts.steps ?? DPR_STEPS;
    this.limitMs = opts.limitMs ?? 17.5;
    this.windowMs = opts.windowMs ?? 2000;
    this.onChange = opts.onChange;
  }

  /** Feed every frame while the game is running (not while paused or hidden). */
  frame(dtMs: number): void {
    if (this.gaveUp || !(dtMs > 0)) return;
    // a single long gap (page hidden, a pause) is not a slow frame
    if (dtMs > 500) return this.gap();
    this.durs.push(dtMs);
    this.total += dtMs;
    if (this.total < this.windowMs) return;
    const p95 = this.p95();
    if (p95 <= this.limitMs || this.total / this.durs.length <= MEAN_LIMIT_MS) {
      while (this.durs.length && this.total - (this.durs[0] as number) >= this.windowMs * 0.95) {
        this.total -= this.durs.shift() as number;
      }
      return;
    }
    if (this.level === 0) this.firstP95 = p95;
    if (this.level < this.steps.length - 1) this.set(this.level + 1);
    else if (p95 > this.firstP95 * 0.93) {
      this.set(0);
      this.gaveUp = true;
    } else this.gap();
  }

  /** Start a new window (after a pause, a loading hitch or a stage change). */
  gap(): void {
    this.durs = [];
    this.total = 0;
  }

  /** Back to full resolution; call on the title or a result screen. */
  reset(): void {
    this.gaveUp = false;
    if (this.level !== 0) this.set(0);
    this.gap();
  }

  private p95(): number {
    const s = [...this.durs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)] as number;
  }

  private set(level: number): void {
    this.level = level;
    this.gap();
    this.onChange(this.steps[level] as number);
  }
}
