/**
 * loop: fixed-timestep game loop (default 60 Hz) on requestAnimationFrame.
 *
 * - `update(dt, tick)` is always called with the same dt (1/hz seconds). Keep the sim pure.
 * - `render(alpha, info)` is called once per animation frame. Keep the previous and the current
 *   sim state and draw `lerp(prev, cur, alpha)`: that is smooth at 120 Hz and in bullet time.
 *   `alpha` keeps its value while paused, so a pause never makes the picture jump.
 * - Speed multiplier (`setSpeed`: 1, 2, 4, 16 ...): more ticks per frame. Speed 2 at 60 fps
 *   is 2 ticks per frame.
 * - Time scale for bullet time (`setTimeScale`, e.g. 0.3): FEWER ticks per real second.
 *   The sim does not need its own time-scale; replays stay deterministic as long as the
 *   input log records the tick number of each command. Do not also slow the sim inside.
 * - Hit-stop (`hitStop(60)`): no ticks for that many real ms. Overlapping calls do not add up.
 * - `info.visualTime`: seconds for cosmetic motion (idle bobbing, shimmer). It runs while the
 *   sim is paused behind the title, and stands still after `freeze(true)` (screenshots).
 * - Catch-up is bounded: at most ceil(speed * timeScale) + maxCatchUp ticks per frame;
 *   any backlog beyond that is dropped (the game slows instead of spiralling).
 * - Pause reasons: `pause('menu')`, `pause('lifecycle')`... The loop runs again only when
 *   every reason has been resumed. Rendering continues while paused.
 */

import type { FpsMeter } from './fps';

const EPS = 1e-6;

export interface FrameInfo {
  /** Real milliseconds since the previous frame (clamped to maxFrameMs). */
  frameMs: number;
  /** Ticks run in this frame. */
  ticks: number;
  /** Total ticks run since start. */
  tick: number;
  paused: boolean;
  speed: number;
  /** The time scale in effect (0 during hit-stop). */
  timeScale: number;
  /** Seconds of cosmetic time; stands still while frozen. */
  visualTime: number;
}

export interface LoopOptions {
  update: (dt: number, tick: number) => void;
  render: (alpha: number, info: FrameInfo) => void;
  /** Ticks per sim second. Default 60. */
  hz?: number;
  /** Extra catch-up ticks allowed per frame. Default 4. */
  maxCatchUp?: number;
  /** Clamp for one frame's real time, ms. Default 250. */
  maxFrameMs?: number;
  /** Optional meter fed with every frame timestamp. */
  fps?: FpsMeter;
  /** Called at the start of each frame before ticking (e.g. to update the time scale). */
  beforeFrame?: (nowMs: number) => void;
  raf?: (cb: (t: number) => void) => number;
  caf?: (id: number) => void;
}

export class Loop {
  readonly hz: number;
  readonly dt: number;
  tick = 0;
  speed = 1;
  timeScale = 1;
  /** Ticks dropped because of the catch-up bound (diagnostic). */
  droppedTicks = 0;

  private readonly stepMs: number;
  private readonly maxCatchUp: number;
  private readonly maxFrameMs: number;
  private readonly opts: LoopOptions;
  private readonly reasons = new Set<string>();
  private acc = 0;
  private last = -1;
  private rafId = 0;
  private running = false;
  private now = 0;
  private stopUntil = -1;
  private stopPending = 0;
  private visual = 0;
  private frozen = false;
  private lastAlpha = 0;

  constructor(opts: LoopOptions) {
    this.opts = opts;
    this.hz = opts.hz ?? 60;
    this.dt = 1 / this.hz;
    this.stepMs = 1000 / this.hz;
    this.maxCatchUp = opts.maxCatchUp ?? 4;
    this.maxFrameMs = opts.maxFrameMs ?? 250;
  }

  get paused(): boolean {
    return this.reasons.size > 0;
  }

  get pauseReasons(): string[] {
    return [...this.reasons];
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = -1;
    this.opts.fps?.gap();
    const raf = this.opts.raf ?? ((cb) => requestAnimationFrame(cb));
    const tickFrame = (t: number): void => {
      if (!this.running) return;
      this.rafId = raf(tickFrame);
      this.frame(t);
    };
    this.rafId = raf(tickFrame);
  }

  stop(): void {
    this.running = false;
    const caf = this.opts.caf ?? ((id) => cancelAnimationFrame(id));
    caf(this.rafId);
  }

  pause(reason = 'user'): void {
    this.reasons.add(reason);
  }

  resume(reason = 'user'): void {
    if (!this.reasons.delete(reason)) return;
    if (this.reasons.size === 0) this.resetClock();
  }

  /** Clear every pause reason (debug / scripted runs). */
  resumeAll(): void {
    if (this.reasons.size === 0) return;
    this.reasons.clear();
    this.resetClock();
  }

  setSpeed(n: number): void {
    if (!Number.isFinite(n) || n <= 0) return;
    this.speed = Math.min(64, n);
  }

  setTimeScale(s: number): void {
    if (!Number.isFinite(s)) return;
    this.timeScale = Math.max(0, Math.min(4, s));
  }

  /** Freeze the sim for `ms` of real time (at most 250). Call it from a tick or a handler. */
  hitStop(ms: number): void {
    if (Number.isFinite(ms) && ms > 0) this.stopPending = Math.max(this.stopPending, Math.min(250, ms));
  }

  get inHitStop(): boolean {
    return this.stopPending > 0 || this.now < this.stopUntil;
  }

  /** Stop sim and cosmetic time for a repeatable screenshot; `step(n)` still works. */
  freeze(on: boolean): void {
    this.frozen = on;
    if (on) this.pause('freeze');
    else this.resume('freeze');
  }

  /** Cosmetic time back to 0: `__dbg.start()` does it, so a seed always gives the same picture. */
  rewindVisual(): void {
    this.visual = 0;
  }

  /** Draw the current state again now (after a canvas resize, which clears it). */
  redraw(): void {
    this.opts.render(this.lastAlpha, this.info(0, 0));
  }

  /** Run n ticks immediately, even while paused, then render once. Returns the tick count. */
  step(n = 1): number {
    const count = Math.max(0, Math.floor(n));
    for (let i = 0; i < count; i++) this.runTick();
    this.lastAlpha = 1; // the current state itself, not a point before it
    if (this.frozen) this.visual += count / this.hz;
    this.redraw();
    return this.tick;
  }

  /** Process one animation frame at time `nowMs`. Public so tests can drive it. */
  frame(nowMs: number): void {
    this.opts.fps?.frame(nowMs);
    this.opts.beforeFrame?.(nowMs);
    let frameMs = this.last < 0 ? 0 : nowMs - this.last;
    this.last = nowMs;
    this.now = nowMs;
    if (frameMs < 0) frameMs = 0;
    if (frameMs > this.maxFrameMs) frameMs = this.maxFrameMs;
    if (!this.frozen) this.visual += frameMs / 1000;

    let ran = 0;
    if (!this.paused) {
      if (this.stopPending > 0) {
        this.stopUntil = Math.max(this.stopUntil, nowMs - frameMs + this.stopPending);
        this.stopPending = 0;
      }
      // Only the part of this frame after the hit-stop counts.
      const live = Math.min(frameMs, Math.max(0, nowMs - this.stopUntil));
      this.acc += live * this.speed * this.timeScale;
      const budget = Math.ceil(this.speed * this.timeScale) + this.maxCatchUp;
      // EPS absorbs float drift so 60 frames of 1000/60 ms are exactly 60 ticks.
      while (this.acc >= this.stepMs - EPS && ran < budget) {
        this.runTick();
        this.acc -= this.stepMs;
        ran++;
        if (this.stopPending > 0) {
          this.acc = Math.min(this.acc, this.stepMs / 2); // a tick asked for hit-stop: hold here
          break;
        }
      }
      if (this.acc < 0) this.acc = 0;
      if (this.acc >= this.stepMs - EPS) {
        this.droppedTicks += Math.floor((this.acc + EPS) / this.stepMs);
        this.acc %= this.stepMs;
      }
    }
    if (!this.paused) this.lastAlpha = Math.min(1 - EPS, this.acc / this.stepMs);
    this.opts.render(this.lastAlpha, this.info(frameMs, ran));
  }

  private runTick(): void {
    this.opts.update(this.dt, this.tick);
    this.tick++;
  }

  private resetClock(): void {
    this.last = -1;
    this.opts.fps?.gap();
  }

  private info(frameMs: number, ticks: number): FrameInfo {
    return {
      frameMs,
      ticks,
      tick: this.tick,
      paused: this.paused,
      speed: this.speed,
      timeScale: this.inHitStop ? 0 : this.timeScale,
      visualTime: this.visual,
    };
  }
}

export interface BulletTimeOptions {
  /** Time scale while held. Default 0.3. */
  scale?: number;
  /** Longest hold at full slow-down, real ms. Default 2000. */
  holdMaxMs?: number;
  /** Ramp back to 1.0 after the hold limit or on release, real ms. Default 250. */
  rampMs?: number;
}

/**
 * Bullet time as the three briefs describe it: 0.3x while a finger holds something, for up to
 * 2 s of real time, then a 0.25 s ramp back to 1.0 (also on release). Feed the result into
 * `loop.setTimeScale()` each frame (e.g. from `beforeFrame`). Pure: pass the clock in.
 */
export class BulletTime {
  readonly scale: number;
  readonly holdMaxMs: number;
  readonly rampMs: number;
  private heldAt = -1;
  private releasedAt = -1;
  private releasedFrom = 1;
  private releaseRamp: number;

  constructor(opts: BulletTimeOptions = {}) {
    this.scale = opts.scale ?? 0.3;
    this.holdMaxMs = opts.holdMaxMs ?? 2000;
    this.rampMs = opts.rampMs ?? 250;
    this.releaseRamp = this.rampMs;
  }

  get active(): boolean {
    return this.heldAt >= 0;
  }

  begin(nowMs: number): void {
    if (this.heldAt >= 0) return;
    this.heldAt = nowMs;
    this.releasedAt = -1;
  }

  /** Release; `rampMs` overrides the ramp for this release (Twang uses 100 ms). */
  end(nowMs: number, rampMs?: number): void {
    if (this.heldAt < 0) return;
    this.releasedFrom = this.value(nowMs);
    this.heldAt = -1;
    this.releasedAt = nowMs;
    this.releaseRamp = rampMs ?? this.rampMs;
  }

  value(nowMs: number): number {
    if (this.heldAt >= 0) {
      const held = nowMs - this.heldAt;
      if (held <= this.holdMaxMs) return this.scale;
      const k = Math.min(1, (held - this.holdMaxMs) / this.rampMs);
      return this.scale + (1 - this.scale) * k;
    }
    if (this.releasedAt >= 0) {
      const k = this.releaseRamp <= 0 ? 1 : Math.min(1, (nowMs - this.releasedAt) / this.releaseRamp);
      if (k >= 1) {
        this.releasedAt = -1;
        return 1;
      }
      return this.releasedFrom + (1 - this.releasedFrom) * k;
    }
    return 1;
  }
}
