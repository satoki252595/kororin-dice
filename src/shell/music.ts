/**
 * music: one track at a time, made of two layers (calm and fever) that always play in step.
 *
 *   audio.music.play('festival');        // now, or as soon as sound and files are there
 *   audio.music.setIntensity(1);         // to the fever layer, starting on the next beat
 *   audio.music.setIntensity(0, { fadeS: 2 });
 *   audio.music.duck({ db: -8, holdS: 0.2, releaseS: 0.4 });
 *
 * All calls work before the sound is unlocked; the state is applied when a context appears.
 * If the fever file arrives late it joins in step.
 */

import type { AudioManifest, Duck, TrackInfo } from './audioManifest';
import { GridScheduler } from './grid';
import { ParamEnv } from './paramEnv';

const dbToGain = (db: number): number => Math.pow(10, db / 20);

/** Gains of [calm, fever] at mix `x`, keeping the loudness steady for layers alike by `rho`. */
export function layerGains(x: number, rho: number): [number, number] {
  const b = Math.max(0, Math.min(1, x));
  const a = 1 - b;
  const n = 1 / Math.sqrt(a * a + b * b + 2 * Math.max(0, Math.min(1, rho)) * a * b);
  return [a * n, b * n];
}

interface Live {
  ctx: BaseAudioContext;
  duckEnv: ParamEnv;
  layers: { gain: GainNode; env: ParamEnv; src: AudioBufferSourceNode | null }[];
  bus: GainNode;
  /** Audio time of the loop's first beat. */
  t0: number;
  playing: string | null;
}

export class MusicPlayer {
  readonly grid: GridScheduler;
  private readonly manifest: AudioManifest;
  private readonly buffer: (key: string) => AudioBuffer | undefined;
  private live: Live | null = null;
  private want: string | null = null;
  private target = 0;
  private fade = { from: 0, to: 0, t0: 0, dur: 0 };

  constructor(manifest: AudioManifest, buffer: (key: string) => AudioBuffer | undefined) {
    this.manifest = manifest;
    this.buffer = buffer;
    this.grid = new GridScheduler(() => this.live?.ctx.currentTime ?? 0, { bpm: 120 });
  }

  /** The track that is audible (or starts with the sound), else null. */
  get track(): string | null {
    return this.want;
  }

  get isPlaying(): boolean {
    return !!this.live?.playing;
  }

  /** Where the crossfade is heading: 0 calm, 1 fever. */
  get intensity(): number {
    return this.target;
  }

  /** The mix at this moment, 0..1. */
  mix(at = this.live?.ctx.currentTime ?? 0): number {
    const f = this.fade;
    if (f.dur <= 0 || at >= f.t0 + f.dur) return at < f.t0 ? f.from : f.to;
    return at <= f.t0 ? f.from : f.from + ((f.to - f.from) * (at - f.t0)) / f.dur;
  }

  play(id: string): void {
    if (!this.manifest.tracks[id]) throw new Error(`unknown track: ${id}`);
    if (this.want === id && this.live?.playing === id) return;
    if (this.live?.playing) this.stopSources(0.25);
    this.want = id;
    this.tryStart();
  }

  stop(fadeS = 0.4): void {
    this.want = null;
    this.stopSources(fadeS);
  }

  /**
   * Crossfade to `x` (0 calm .. 1 fever). It starts on the next beat unless `now` is set, and a
   * full fade takes `fadeS` (default 0.5 s).
   */
  setIntensity(x: number, opts: { fadeS?: number; now?: boolean } = {}): void {
    const to = Math.max(0, Math.min(1, x));
    if (to === this.target) return;
    this.target = to;
    const live = this.live;
    if (!live) {
      this.fade = { from: to, to, t0: 0, dur: 0 };
      return;
    }
    const now = live.ctx.currentTime;
    const start = opts.now || !live.playing ? now : this.nextGridTime({ division: 1 });
    this.scheduleMix(to, start, opts.fadeS ?? 0.5);
  }

  /** Audio time of the next grid line (default 16ths, `division: 1` = beats). */
  nextGridTime(opts: { after?: number; division?: number; maxSlip?: number } = {}): number {
    return this.grid.nextGridTime(opts);
  }

  /** Push the music down for a moment (SfxPlayer does it for effects that ask for it). */
  duck(d: Duck): void {
    const live = this.live;
    if (!live) return;
    const t = live.ctx.currentTime;
    const lo = Math.min(live.duckEnv.valueAt(t), dbToGain(d.db));
    live.duckEnv.hold(t);
    live.duckEnv.lin(lo, t + 0.02);
    live.duckEnv.set(lo, t + 0.02 + d.holdS);
    live.duckEnv.lin(1, t + 0.02 + d.holdS + d.releaseS);
  }

  // ---------------------------------------------------------------- used by ShellAudio

  attach(ctx: BaseAudioContext, dest: AudioNode): void {
    const bus = ctx.createGain();
    bus.connect(dest);
    const layers = [0, 1].map(() => {
      const gain = ctx.createGain();
      gain.connect(bus);
      return { gain, env: new ParamEnv(gain.gain, 0), src: null };
    });
    this.live = { ctx, bus, duckEnv: new ParamEnv(bus.gain, 1), layers, t0: 0, playing: null };
    this.fade = { from: this.target, to: this.target, t0: 0, dur: 0 };
    this.tryStart();
  }

  detach(): void {
    this.stopSources(0);
    this.live?.bus.disconnect();
    this.live = null;
  }

  bufferArrived(): void {
    this.tryStart();
  }

  // ---------------------------------------------------------------- internals

  private tryStart(): void {
    const live = this.live;
    const id = this.want;
    if (!live || !id) return;
    const info = this.manifest.tracks[id] as TrackInfo;
    if (live.playing === null) {
      if (!this.buffer(`${id}:0`)) return;
      live.playing = id;
      live.t0 = live.ctx.currentTime + 0.06;
      this.grid.bpm = info.bpm;
      this.grid.start(live.t0);
      this.applyMix(live.ctx.currentTime);
    }
    if (live.playing !== id) return;
    live.layers.forEach((l, i) => {
      const buf = this.buffer(`${id}:${i}`);
      if (l.src || !buf) return;
      const src = live.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = info.loopStart;
      src.loopEnd = info.loopEnd;
      src.connect(l.gain);
      // both layers read the same place of the loop, also when one starts later
      const at = Math.max(live.t0, live.ctx.currentTime + 0.03);
      const len = info.loopEnd - info.loopStart;
      src.start(at, info.loopStart + ((at - live.t0) % len));
      l.src = src;
    });
  }

  private stopSources(fadeS: number): void {
    const live = this.live;
    if (!live) return;
    const t = live.ctx.currentTime;
    for (const l of live.layers) {
      if (!l.src) continue;
      // fade on a gain of its own: the next track uses the layer gains at once
      const g = live.ctx.createGain();
      g.gain.setValueAtTime(l.env.valueAt(t), t);
      g.gain.linearRampToValueAtTime(0, t + Math.max(0.01, fadeS));
      l.src.disconnect();
      l.src.connect(g).connect(live.bus);
      l.src.stop(t + Math.max(0.01, fadeS) + 0.02);
      l.src.onended = () => g.disconnect();
      l.src = null;
    }
    live.playing = null;
    this.grid.stop();
  }

  private rho(): number {
    const id = this.live?.playing ?? this.want;
    return id ? (this.manifest.tracks[id]?.layerCorrelation ?? 0) : 0;
  }

  /** A track of one layer plays it whatever the intensity is. */
  private gains(x: number): [number, number] {
    const id = this.live?.playing ?? this.want, one = !!id && this.manifest.tracks[id]?.layers.length === 1;
    return one ? [1, 0] : layerGains(x, this.rho());
  }
  private applyMix(t: number): void {
    const live = this.live;
    if (!live) return;
    const g = this.gains(this.mix(t));
    live.layers.forEach((l, i) => {
      l.env.hold(t);
      l.env.set(g[i] as number, t);
    });
  }

  private scheduleMix(to: number, at: number, fadeS: number): void {
    const live = this.live;
    if (!live) return;
    const now = live.ctx.currentTime;
    const start = Math.max(at, now + 0.005);
    // a fade that is still running stops where it is until the new one starts
    const from = this.mix(now);
    const dur = Math.max(0.02, fadeS * Math.abs(to - from));
    const STEPS = 12;
    live.layers.forEach((l, i) => {
      l.env.hold(now);
      l.env.set(this.gains(from)[i] as number, start);
      for (let k = 1; k <= STEPS; k++) {
        const x = from + ((to - from) * k) / STEPS;
        l.env.lin(this.gains(x)[i] as number, start + (dur * k) / STEPS);
      }
    });
    this.fade = { from, to, t0: start, dur };
  }
}
