/**
 * The audio manifest: src/audio/manifest.json, written by tools/audio/build.mjs and bundled with
 * the code. `v` is a hash of the file and goes into its URL (`calm.m4a?v=...`), so code and
 * audio of two releases can never be mixed up, online, offline or through a cache.
 */

export interface LayerInfo {
  file: string;
  v: string;
  lufs: number;
  truePeak: number;
}

export interface TrackInfo {
  bpm: number;
  beatsPerBar: number;
  bars: number;
  /** The seamless window in seconds; the file repeats 1 s of the loop on both sides of it. */
  loopStart: number;
  loopEnd: number;
  /** How alike the two layers are (0..1); keeps the loudness steady in the crossfade. */
  layerCorrelation: number;
  /** [calm, fever]: same bars, same tempo, always playing in step. Fever may be missing. */
  layers: [LayerInfo, LayerInfo?];
}

export interface Duck {
  /** How far the music goes down, dB (negative). */
  db: number;
  holdS: number;
  releaseS: number;
}

export interface SfxInfo {
  file: string;
  v: string;
  /** Measured loudness of the file (highest 400 ms), LUFS. */
  lufs: number;
  /** Most copies of this effect at once; the oldest one stops. */
  voices: number;
  /** Higher wins when all voices of the player are in use. */
  priority: number;
  /** Calls closer together than this are dropped (a crowd popping in one frame). */
  minGapMs: number;
  duck?: Duck;
}

export interface AudioManifest {
  /** Semitones of the rising-chain scale within one octave, in the key of the music. */
  chainScale: number[];
  tracks: Record<string, TrackInfo>;
  sfx: Record<string, SfxInfo>;
}

/** Semitones above the recorded pitch for step `n` of a chain; it stops rising after `maxSteps`. */
export function chainSemitones(scale: readonly number[], n: number, maxSteps = 12): number {
  const i = Math.max(0, Math.min(maxSteps, Math.floor(n)));
  return 12 * Math.floor(i / scale.length) + (scale[i % scale.length] as number);
}
