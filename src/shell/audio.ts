/**
 * audio: one AudioContext, a small mixer, the two-layer music player and the effect player.
 *
 *   music (layers, duck) ─ music bus ─┐
 *                 effects ─ sfx bus ──┴─ trim ─ limiter ─ mute ─ destination
 *
 * Rules learned on real iPhones:
 * - The game never waits for sound. `unlock()` only asks; `state` tells what came of it.
 * - The context is created inside the first tap. Until it runs, EVERY later tap (`click` or
 *   `touchend`) asks again. A drag does not unlock on iOS, which is why the title is a tap.
 * - A context that three taps could not start is thrown away and a new one is made.
 * - `navigator.audioSession.type` is 'playback' only while the game's sound is on (then the
 *   silent switch does not mute it), and 'ambient' while it is muted.
 * - Files are fetched and decoded before the first tap with an OfflineAudioContext, always at
 *   44.1 kHz, so loop points are exact on every device. Files that fail are fetched again on a
 *   later tap; the game plays without them meanwhile.
 */

import type { AudioManifest } from './audioManifest';
import { MusicPlayer } from './music';
import { SfxPlayer } from './sfx';

export type AudioStateName = 'none' | AudioContextState | 'interrupted';

/** Bus gains. tools/audio/proof.mjs renders this mixer and measures what comes out. */
export const MIX = {
  musicDb: -3,
  sfxDb: -4,
  /** Undoes the make-up gain browsers add inside DynamicsCompressor for the limiter below. */
  trimDb: -3.42,
  limiter: { threshold: -6, knee: 0, ratio: 20, attack: 0.002, release: 0.09 },
} as const;

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

export interface Mixer {
  music: GainNode;
  sfx: GainNode;
  out: GainNode;
}

/** The mixer alone, for a live or an offline context. */
export function buildMixer(ctx: BaseAudioContext, destination: AudioNode = ctx.destination): Mixer {
  const g = (v: number): GainNode => {
    const n = ctx.createGain();
    n.gain.value = v;
    return n;
  };
  const music = g(dbToGain(MIX.musicDb));
  const sfx = g(dbToGain(MIX.sfxDb));
  const trim = g(dbToGain(MIX.trimDb));
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = MIX.limiter.threshold;
  lim.knee.value = MIX.limiter.knee;
  lim.ratio.value = MIX.limiter.ratio;
  lim.attack.value = MIX.limiter.attack;
  lim.release.value = MIX.limiter.release;
  const out = g(1);
  music.connect(trim);
  sfx.connect(trim);
  trim.connect(lim).connect(out).connect(destination);
  return { music, sfx, out };
}

type AudioCtor = typeof AudioContext;
interface AudioWindow {
  AudioContext?: AudioCtor;
  webkitAudioContext?: AudioCtor;
  OfflineAudioContext?: typeof OfflineAudioContext;
}

const DECODE_RATE = 44100;
/** Taps without a running context before it is replaced, and the least time they must span. */
const REPLACE_AFTER_TAPS = 3;
const REPLACE_AFTER_MS = 1500;
const RETRY_LOAD_MS = 1500;

export interface ShellAudioOptions {
  manifest: AudioManifest;
  /** Folder of the audio files, with a trailing slash. Default './audio/'. */
  base?: string;
  /** Creates the level meter (costs a little; the debug switch turns it on). */
  meter?: boolean;
  onUnlock?: () => void;
}

export class ShellAudio {
  ctx: AudioContext | null = null;
  readonly music: MusicPlayer;
  readonly sfx: SfxPlayer;
  /** Unlock attempts, contexts replaced and load errors, for telemetry and the debug API. */
  readonly stats = { unlocks: 0, rejected: 0, replaced: 0, errors: [] as string[] };
  muted = false;
  musicMuted = false;
  sfxMuted = false;

  private mixer: Mixer | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly manifest: AudioManifest;
  private readonly base: string;
  private readonly opts: ShellAudioOptions;
  private readonly wanted: { key: string; url: string }[] = [];
  private readonly buffers = new Map<string, AudioBuffer>();
  private loading = false;
  private lastLoad = -Infinity;
  /** False while the lifecycle keeps the sound off: then only its own resume tap may start it. */
  private wantRunning = true;
  private stuckTaps = 0;
  private stuckSince = 0;
  private lastAttempt = -Infinity;
  private pump = 0;

  constructor(opts: ShellAudioOptions) {
    this.opts = opts;
    this.manifest = opts.manifest;
    this.base = opts.base ?? './audio/';
    this.music = new MusicPlayer(this.manifest, (k) => this.buffers.get(k));
    this.sfx = new SfxPlayer(this.manifest, (k) => this.buffers.get(k), (d) => this.music.duck(d));
    const add = (key: string, f: { file: string; v: string }): void => {
      this.wanted.push({ key, url: `${this.base}${f.file}?v=${f.v}` });
    };
    // the small effects first, they are what the first seconds need; then the tracks in the order
    // of tools/audio/index.mjs, each with its calm layer before its fever layer
    for (const [name, s] of Object.entries(this.manifest.sfx)) add(`sfx:${name}`, s);
    for (const [id, t] of Object.entries(this.manifest.tracks)) t.layers.forEach((l, i) => l && add(`${id}:${i}`, l));
    const onTap = (): void => {
      if (this.wantRunning && this.state !== 'running') this.unlock();
    };
    document.addEventListener('touchend', onTap, true);
    document.addEventListener('click', onTap, true);
    void this.load();
  }

  /** 'none' until the first tap, then the context state ('running', 'suspended', ...). */
  get state(): AudioStateName {
    return this.ctx ? (this.ctx.state as AudioStateName) : 'none';
  }

  now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** Keys decoded so far, e.g. 'festival:0', 'sfx:pop'. */
  loaded(): string[] {
    return [...this.buffers.keys()];
  }

  /** Ask for sound; call inside a tap handler. Never throws, never blocks. */
  unlock(): void {
    this.wantRunning = true;
    // touchend and click of one tap both arrive here; count them once
    const t = performance.now();
    const fresh = t - this.lastAttempt > 400;
    this.lastAttempt = t;
    try {
      this.applySession();
      if (fresh) this.replaceIfStuck(t);
      if (!this.ctx) this.create();
      const ctx = this.ctx;
      if (!ctx) return;
      this.stats.unlocks++;
      if (ctx.state !== 'running') {
        if (fresh) this.sfx.graceUntil = t + 400;
        ctx.resume().catch((e: unknown) => {
          this.stats.rejected++;
          this.fail('resume', e);
        });
      }
      // The classic iOS unlock: one silent sample started inside the gesture.
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
      this.startPump();
    } catch (e) {
      this.fail('unlock', e);
    }
    void this.load();
    this.opts.onUnlock?.();
  }

  /** Sound off while the page is hidden or paused; only `resume()` in a tap brings it back. */
  suspend(): void {
    this.wantRunning = false;
    clearInterval(this.pump);
    this.pump = 0;
    if (this.ctx?.state === 'running') this.ctx.suspend().catch(() => undefined);
  }

  resume(): void {
    this.unlock();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.applyMutes();
  }

  setMusicMuted(m: boolean): void {
    this.musicMuted = m;
    this.applyMutes();
  }

  setSfxMuted(m: boolean): void {
    this.sfxMuted = m;
    this.applyMutes();
  }

  /** Is anything of the game meant to be heard? */
  get soundOn(): boolean {
    return !this.muted && !(this.musicMuted && this.sfxMuted);
  }

  /** Output level now in dBFS (needs `meter: true`); -Infinity when silent or not running. */
  meter(): { rmsDb: number; peakDb: number } {
    const a = this.analyser;
    if (!a || this.state !== 'running') return { rmsDb: -Infinity, peakDb: -Infinity };
    const d = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(d);
    let sum = 0;
    let peak = 0;
    for (const x of d) {
      sum += x * x;
      peak = Math.max(peak, Math.abs(x));
    }
    const db = (x: number): number => (x > 0 ? 20 * Math.log10(x) : -Infinity);
    return { rmsDb: db(Math.sqrt(sum / d.length)), peakDb: db(peak) };
  }

  // ---------------------------------------------------------------- internals

  private fail(what: string, e: unknown): void {
    this.stats.errors.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);
    if (this.stats.errors.length > 10) this.stats.errors.shift();
  }

  private replaceIfStuck(t: number): void {
    if (!this.ctx || this.ctx.state === 'running') {
      this.stuckTaps = 0;
      return;
    }
    if (this.stuckTaps++ === 0) this.stuckSince = t;
    if (this.stuckTaps < REPLACE_AFTER_TAPS || t - this.stuckSince < REPLACE_AFTER_MS) return;
    const old = this.ctx;
    this.stuckTaps = 0;
    this.stats.replaced++;
    this.music.detach();
    this.sfx.detach();
    this.ctx = null;
    this.mixer = null;
    this.analyser = null;
    old.close().catch(() => undefined);
  }

  private create(): void {
    const w = window as unknown as AudioWindow;
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.mixer = buildMixer(ctx);
    if (this.opts.meter) {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.mixer.out.connect(this.analyser);
    }
    ctx.addEventListener('statechange', () => {
      if (ctx === this.ctx && ctx.state === 'running') this.stuckTaps = 0;
    });
    this.applyMutes(0);
    this.sfx.attach(ctx, this.mixer.sfx);
    this.music.attach(ctx, this.mixer.music);
  }

  private applyMutes(fadeS = 0.04): void {
    this.applySession();
    const set = (n: GainNode | undefined, v: number): void => {
      if (!n || !this.ctx) return;
      const t = this.ctx.currentTime;
      n.gain.cancelScheduledValues(t);
      if (fadeS > 0) n.gain.setTargetAtTime(v, t, fadeS / 3);
      else n.gain.value = v;
    };
    set(this.mixer?.out, this.muted ? 0 : 1);
    set(this.mixer?.music, this.musicMuted ? 0 : dbToGain(MIX.musicDb));
    set(this.mixer?.sfx, this.sfxMuted ? 0 : dbToGain(MIX.sfxDb));
  }

  private applySession(): void {
    try {
      const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (!s) return;
      const type = this.soundOn ? 'playback' : 'ambient';
      if (s.type !== type) s.type = type;
    } catch (e) {
      this.fail('audioSession', e);
    }
  }

  private startPump(): void {
    if (!this.pump) this.pump = window.setInterval(() => this.music.grid.pump(), 25);
  }

  /** Fetch and decode what is missing. One run at a time; a failed run is retried on a tap. */
  private async load(): Promise<void> {
    if (this.loading || performance.now() - this.lastLoad < RETRY_LOAD_MS) return;
    const missing = this.wanted.filter((f) => !this.buffers.has(f.key));
    if (missing.length === 0) return;
    this.loading = true;
    try {
      const w = window as unknown as AudioWindow;
      const decoder: BaseAudioContext | null = w.OfflineAudioContext ? new w.OfflineAudioContext(1, 1, DECODE_RATE) : this.ctx;
      if (!decoder) return;
      // three at a time: quick on a slow network without starving the game's own requests
      const queue = [...missing];
      const worker = async (): Promise<void> => {
        for (let f = queue.shift(); f; f = queue.shift()) {
          try {
            const r = await fetch(f.url);
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const buf = await decoder.decodeAudioData(await r.arrayBuffer());
            this.buffers.set(f.key, buf);
            if (!f.key.startsWith('sfx:')) this.music.bufferArrived();
          } catch (e) {
            this.fail(f.url, e);
          }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    } catch (e) {
      this.fail('load', e);
    } finally {
      this.loading = false;
      this.lastLoad = performance.now();
    }
  }
}
