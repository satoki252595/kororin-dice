// Numbers to judge a mix by when nobody can listen: loudness, dynamics, spectral balance,
// stereo width, onset density. Works on any audio file, so a track can be compared with music
// that is known to be good.
//   node tools/audio/analyze.mjs file [file ...]
import path from 'node:path';
import { decode, fft, loudness, SR } from './lib.mjs';

const EDGES = [30, 80, 200, 500, 1200, 3000, 7000, 16000];

export function analyze(source) {
  const ch = typeof source === 'string' ? decode(source) : source;
  const [l, r] = ch;
  const W = 4096;
  const HOP = 1024;
  const hann = Float64Array.from({ length: W }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W));
  const bands = new Float64Array(EDGES.length - 1);
  const chroma = new Float64Array(12);
  let prev = new Float64Array(W / 2);
  const flux = [];
  for (let s = 0; s + W < l.length; s += HOP) {
    const re = new Float64Array(W);
    const im = new Float64Array(W);
    for (let i = 0; i < W; i++) re[i] = 0.5 * (l[s + i] + r[s + i]) * hann[i];
    fft(re, im);
    const mag = new Float64Array(W / 2);
    let f = 0;
    for (let k = 1; k < W / 2; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      const hz = (k * SR) / W;
      for (let b = 0; b < bands.length; b++) if (hz >= EDGES[b] && hz < EDGES[b + 1]) bands[b] += p;
      if (hz > 200 && hz < 2500) chroma[(((Math.round(69 + 12 * Math.log2(hz / 440)) % 12) + 12) % 12)] += p;
      mag[k] = Math.log1p(100 * Math.sqrt(p));
      f += Math.max(0, mag[k] - prev[k]);
    }
    prev = mag;
    flux.push(f);
  }
  const mean = flux.reduce((a, b) => a + b, 0) / flux.length;
  let onsets = 0;
  for (let i = 2; i < flux.length - 2; i++) if (flux[i] > 1.5 * mean && flux[i] >= flux[i - 1] && flux[i] > flux[i + 1] && flux[i] > flux[i - 2]) onsets++;
  const total = bands.reduce((a, b) => a + b, 0);
  let mid = 0;
  let side = 0;
  let cross = 0;
  let el = 0;
  let er = 0;
  for (let i = 0; i < l.length; i++) {
    mid += (l[i] + r[i]) ** 2;
    side += (l[i] - r[i]) ** 2;
    cross += l[i] * r[i];
    el += l[i] * l[i];
    er += r[i] * r[i];
  }
  const cmax = Math.max(...chroma);
  return {
    seconds: l.length / SR,
    ...loudness(ch),
    bandsDb: Array.from(bands, (b) => 10 * Math.log10(b / total + 1e-12)),
    sideDb: 10 * Math.log10(side / mid + 1e-12),
    stereoCorrelation: cross / Math.sqrt(el * er + 1e-12),
    onsetsPerSecond: (onsets * SR) / l.length,
    chroma: Array.from(chroma, (c) => c / cmax),
  };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  console.log(`bands (dB of the total): ${EDGES.slice(0, -1).map((e, i) => `${e}-${EDGES[i + 1]}`).join(' | ')} Hz`);
  const f1 = (x) => x.toFixed(1);
  for (const file of process.argv.slice(2)) {
    const a = analyze(file);
    console.log(`${path.basename(file)}: ${f1(a.seconds)} s, I ${f1(a.I)} LUFS, LRA ${f1(a.LRA)}, TP ${f1(a.TP)}, side ${f1(a.sideDb)} dB, onsets ${f1(a.onsetsPerSecond)}/s`);
    console.log(`   bands ${a.bandsDb.map(f1).join(' | ')}`);
    console.log(`   chroma C..B ${a.chroma.map((c) => Math.round(9 * c)).join('')}`);
  }
}
