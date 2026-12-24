import { describe, expect, it } from 'vitest';
import manifest from '../audio/manifest.json';
import { chainSemitones, type AudioManifest, type Duck, type SfxInfo } from './audioManifest';
import { layerGains } from './music';
import { MAX_VOICES, SfxPlayer } from './sfx';

/** Just enough of an AudioContext to count what plays. */
function fake(infos: Record<string, Partial<SfxInfo>>, seconds = 1) {
  const started: { rate: number; at: number; stopped: number | null }[] = [];
  const ctx = {
    currentTime: 0,
    state: 'running',
    createBufferSource: () => {
      const s = { rate: 1, at: 0, stopped: null as number | null };
      return { buffer: null, playbackRate: { set value(v: number) { s.rate = v; } }, connect: () => undefined, start: (t: number) => { s.at = t; started.push(s); }, stop: (t: number) => { s.stopped = t; }, onended: null };
    },
    createGain: () => ({ gain: { value: 1, setTargetAtTime: () => undefined }, connect: () => undefined, disconnect: () => undefined }),
  };
  const sfx: Record<string, SfxInfo> = {};
  for (const [k, v] of Object.entries(infos)) sfx[k] = { file: k, v: '', lufs: -16, voices: 4, priority: 1, minGapMs: 0, ...v };
  const ducks: Duck[] = [];
  const player = new SfxPlayer({ chainScale: [0, 2, 4, 7, 9], tracks: {}, sfx }, () => ({ duration: seconds }) as AudioBuffer, (d) => ducks.push(d));
  player.attach(ctx as unknown as BaseAudioContext, {} as AudioNode);
  return { ctx, player, started, ducks };
}

describe('rising chains', () => {
  it('climb the scale octave by octave and stop at the top', () => {
    const scale = [0, 2, 4, 7, 9];
    expect([0, 1, 4, 5, 6, 10, 12].map((n) => chainSemitones(scale, n))).toEqual([0, 2, 9, 12, 14, 24, 28]);
    expect(chainSemitones(scale, 99)).toBe(28);
    expect(chainSemitones(scale, -1)).toBe(0);
  });
  it('become playback rates', () => {
    const { player, started } = fake({ pop: {} });
    player.play('pop', { step: 5 });
    expect(started[0]!.rate).toBeCloseTo(2);
  });
});

describe('voices', () => {
  it('the oldest copy of an effect gives way', () => {
    const { ctx, player, started } = fake({ pop: { voices: 3 } });
    for (let i = 0; i < 5; i++) {
      ctx.currentTime = i * 0.1;
      expect(player.play('pop')).toBe(true);
    }
    expect(player.active).toBe(3);
    expect(started.map((s) => s.stopped !== null)).toEqual([true, true, false, false, false]);
  });
  it('calls closer than minGapMs are dropped', () => {
    const { ctx, player } = fake({ pop: { minGapMs: 40 } });
    expect(player.play('pop')).toBe(true);
    ctx.currentTime = 0.02;
    expect(player.play('pop')).toBe(false);
    ctx.currentTime = 0.05;
    expect(player.play('pop')).toBe(true);
    expect(player.stats).toMatchObject({ played: 2, dropped: 1 });
  });
  it('when all are in use the important one wins, and ducks the music', () => {
    const { ctx, player, ducks } = fake({ small: { voices: 99, priority: 1 }, big: { priority: 9, duck: { db: -6, holdS: 0.1, releaseS: 0.2 } } });
    for (let i = 0; i < MAX_VOICES; i++) {
      ctx.currentTime = i * 0.001;
      player.play('small');
    }
    expect(player.active).toBe(MAX_VOICES);
    expect(player.play('big')).toBe(true);
    expect(player.active).toBe(MAX_VOICES);
    expect(ducks).toHaveLength(1);
    const full = fake({ small: { voices: 99, priority: 1 }, big: { voices: 99, priority: 9 } });
    for (let i = 0; i < MAX_VOICES; i++) full.player.play('big');
    expect(full.player.play('small')).toBe(false);
  });
  it('stays silent, without a backlog, while the sound is not running', () => {
    const { ctx, player } = fake({ pop: {} });
    ctx.state = 'suspended';
    expect(player.play('pop')).toBe(false);
  });
});

describe('music', () => {
  it('the crossfade keeps the loudness for any likeness of the layers', () => {
    for (const rho of [0, 0.4, 0.9]) {
      expect(layerGains(0, rho)).toEqual([1, 0]);
      for (const x of [0.1, 0.5, 0.8]) {
        const [a, b] = layerGains(x, rho);
        expect(a * a + b * b + 2 * rho * a * b).toBeCloseTo(1, 5);
      }
      expect(layerGains(1, rho)[1]).toBeCloseTo(1);
    }
  });
  it('the manifest in the repository is complete', () => {
    const m = manifest as unknown as AudioManifest;
    expect(Object.keys(m.tracks).length).toBeGreaterThan(0);
    for (const t of Object.values(m.tracks)) {
      expect(t.layers.length === 1 || t.layers.length === 2).toBe(true);
      expect(t.loopEnd - t.loopStart).toBeCloseTo((t.bars * t.beatsPerBar * 60) / t.bpm, 4);
    }
  });
});
