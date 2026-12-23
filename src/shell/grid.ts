/**
 * grid: a look-ahead scheduler that announces every 16th of the music with its exact audio
 * time. MusicPlayer anchors it to the loop, so step 0 is always the first beat of the loop.
 * Use it for anything that should move or sound with the music:
 *
 *   audio.music.grid.onStep((step, time) => { if (step % 4 === 0) pulse(time); });
 *   audio.sfx.play('pop', { when: audio.music.nextGridTime() });
 */

export type StepListener = (step: number, time: number) => void;

const STALL_S = 0.25;

export class GridScheduler {
  bpm: number;
  readonly stepsPerBeat: number;
  readonly lookAhead: number;
  /** Index of the next step to announce, counted from the start of the music. */
  step = 0;
  private nextTime = 0;
  private running = false;
  private readonly listeners: StepListener[] = [];
  private readonly clock: () => number;

  constructor(clock: () => number, opts: { bpm: number; stepsPerBeat?: number; lookAhead?: number }) {
    this.clock = clock;
    this.bpm = opts.bpm;
    this.stepsPerBeat = opts.stepsPerBeat ?? 4;
    this.lookAhead = opts.lookAhead ?? 0.12;
  }

  get isRunning(): boolean {
    return this.running;
  }

  stepDuration(): number {
    return 60 / this.bpm / this.stepsPerBeat;
  }

  onStep(fn: StepListener): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  start(at: number): void {
    this.step = 0;
    this.nextTime = at;
    this.running = true;
  }

  stop(): void {
    this.running = false;
  }

  /** Announce due steps; call every 25 ms or once per frame. Returns how many were announced. */
  pump(): number {
    if (!this.running) return 0;
    const now = this.clock();
    const d = this.stepDuration();
    // After a long stall skip silently to the next future step instead of firing a burst.
    if (this.nextTime < now - STALL_S) {
      const skip = Math.ceil((now - this.nextTime) / d);
      this.nextTime += skip * d;
      this.step += skip;
    }
    let n = 0;
    while (this.nextTime < now + this.lookAhead) {
      for (const fn of this.listeners) fn(this.step, this.nextTime);
      this.step++;
      this.nextTime += d;
      n++;
    }
    return n;
  }

  /**
   * Audio time of the next grid line at or after `after` (default now). `division`: lines per
   * beat (default 4 = 16ths). `maxSlip`: when the line is further away than this many seconds,
   * return `after` itself (play now). Without running music it returns `after`.
   */
  nextGridTime(opts: { after?: number; division?: number; maxSlip?: number } = {}): number {
    const t = opts.after ?? this.clock();
    if (!this.running) return t;
    const d = 60 / this.bpm / (opts.division ?? this.stepsPerBeat);
    const k = Math.ceil((t - this.nextTime) / d - 1e-9);
    const g = this.nextTime + k * d;
    if (opts.maxSlip !== undefined && g - t > opts.maxSlip) return t;
    return g;
  }
}
