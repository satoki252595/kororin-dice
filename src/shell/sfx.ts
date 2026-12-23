/**
 * sfx: plays the effect files with voice limits, rising chains and ducking.
 *
 *   audio.sfx.play('tap');
 *   audio.sfx.play('pop', { step: chainLength });          // rises along the music's own scale
 *   audio.sfx.play('hit', { gain: 0.6, pan: -0.4, rate: 0.95 });
 *   audio.sfx.play('pop', { when: audio.music.nextGridTime({ maxSlip: 0.08 }) });
 *
 * How many copies may sound at once, which effect wins when all voices are busy, the shortest
 * gap between two calls and how much the music ducks are set per effect in tools/audio/sfx.mjs.
 */

import { chainSemitones, type AudioManifest, type Duck, type SfxInfo } from './audioManifest';

export interface PlayOptions {
  /** Position in a rising chain: 0 = as recorded, then up the scale (it stops after 12). */
  step?: number;
  gain?: number;
  /** -1 left .. 1 right. */
  pan?: number;
  /** Extra playback rate on top of `step` (small random changes keep repeats alive). */
  rate?: number;
  /** Audio time; default now. */
  when?: number;
}

interface Voice {
  name: string;
  priority: number;
  start: number;
  end: number;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

export const MAX_VOICES = 24;
const STEAL_FADE = 0.012;

export class SfxPlayer {
  readonly stats = { played: 0, dropped: 0, stolen: 0 };
  private readonly manifest: AudioManifest;
  private readonly buffer: (key: string) => AudioBuffer | undefined;
  private readonly onDuck: (d: Duck) => void;
  private ctx: BaseAudioContext | null = null;
  private dest: AudioNode | null = null;
  /** Until this time (performance clock) a context that is still waking up is good enough. */
  graceUntil = 0;
  private voices: Voice[] = [];
  private readonly lastAt = new Map<string, number>();

  constructor(manifest: AudioManifest, buffer: (key: string) => AudioBuffer | undefined, onDuck: (d: Duck) => void) {
    this.manifest = manifest;
    this.buffer = buffer;
    this.onDuck = onDuck;
  }

  get active(): number {
    this.reap();
    return this.voices.length;
  }

  /** Returns false when nothing will be heard (no sound yet, too soon, everything busy). */
  play(name: string, o: PlayOptions = {}): boolean {
    const info = this.manifest.sfx[name];
    if (!info) throw new Error(`unknown effect: ${name}`);
    const ctx = this.ctx;
    const buf = this.buffer(`sfx:${name}`);
    if (!ctx || !this.dest || !buf) return false;
    // A context that is not running would play the whole backlog at once when it wakes up. Only
    // right after the unlocking tap is it about to run: the start sound must not be lost.
    if (ctx.state !== 'running' && performance.now() > this.graceUntil) return false;
    const t = Math.max(ctx.currentTime, o.when ?? 0);
    const last = this.lastAt.get(name) ?? -Infinity;
    if (Math.abs(t - last) * 1000 < info.minGapMs) return this.drop();
    if (!this.makeRoom(name, info, t)) return this.drop();
    this.lastAt.set(name, t);

    const semis = o.step === undefined ? 0 : chainSemitones(this.manifest.chainScale, o.step);
    const rate = Math.pow(2, semis / 12) * (o.rate ?? 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = o.gain ?? 1;
    let tail: AudioNode = gain;
    if (o.pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      gain.connect(p);
      tail = p;
    }
    src.connect(gain);
    tail.connect(this.dest);
    src.start(t);
    const v: Voice = { name, priority: info.priority, start: t, end: t + buf.duration / rate, src, gain };
    src.onended = () => {
      tail.disconnect();
      this.voices = this.voices.filter((x) => x !== v);
    };
    this.voices.push(v);
    this.stats.played++;
    if (info.duck) this.onDuck(info.duck);
    return true;
  }

  stopAll(): void {
    for (const v of [...this.voices]) this.steal(v);
  }

  attach(ctx: BaseAudioContext, dest: AudioNode): void {
    this.ctx = ctx;
    this.dest = dest;
  }

  detach(): void {
    this.voices = [];
    this.lastAt.clear();
    this.ctx = null;
    this.dest = null;
  }

  private drop(): false {
    this.stats.dropped++;
    return false;
  }

  private reap(): void {
    const t = this.ctx?.currentTime ?? 0;
    this.voices = this.voices.filter((v) => v.end > t);
  }

  private makeRoom(name: string, info: SfxInfo, t: number): boolean {
    this.voices = this.voices.filter((v) => v.end > t);
    const same = this.voices.filter((v) => v.name === name);
    if (same.length >= info.voices) this.steal(same.reduce((a, b) => (b.start < a.start ? b : a)));
    if (this.voices.length < MAX_VOICES) return true;
    // full: the least important voice gives way, the oldest first; never a more important one
    const victim = this.voices.reduce((a, b) => (b.priority < a.priority || (b.priority === a.priority && b.start < a.start) ? b : a));
    if (victim.priority > info.priority) return false;
    this.steal(victim);
    return true;
  }

  private steal(v: Voice): void {
    const t = this.ctx?.currentTime ?? 0;
    v.gain.gain.setTargetAtTime(0, t, STEAL_FADE / 3);
    try {
      v.src.stop(Math.max(t, v.start) + STEAL_FADE);
    } catch {
      /* already stopped */
    }
    this.voices = this.voices.filter((x) => x !== v);
    this.stats.stolen++;
  }
}
