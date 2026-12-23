// Shared helpers of the audio tools: ffmpeg in and out, loudness, pitch, small DSP.
// Needs ffmpeg on PATH (or FFMPEG=/path/to/ffmpeg). Only people who change the sound need it:
// the rendered .m4a files are in the repository.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SR = 44100;
export const ROOT = path.resolve(import.meta.dirname, '../..');
export const FFMPEG = process.env.FFMPEG || 'ffmpeg';
export const dbToGain = (db) => Math.pow(10, db / 20);
export const gainToDb = (g) => 20 * Math.log10(Math.max(1e-12, g));
export const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

let tmp = null;
/** A private folder that is removed when the process ends. */
export function tmpDir() {
  if (!tmp) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'game-audio-'));
    process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  }
  return tmp;
}

export function ffmpeg(args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostats', '-nostdin', ...args], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 });
  if (r.error) throw new Error(`ffmpeg did not start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}: ${r.stderr.toString().slice(-1500)}`);
  return r;
}

/** Decode any audio file to Float32 channels. */
export function decode(file, { sr = SR, channels = 2 } = {}) {
  const b = ffmpeg(['-v', 'error', '-i', file, '-f', 'f32le', '-ac', String(channels), '-ar', String(sr), '-']).stdout;
  const all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.byteLength & ~3)));
  const n = Math.floor(all.length / channels);
  return Array.from({ length: channels }, (_, c) => {
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = all[i * channels + c];
    return x;
  });
}

function rawOf(ch) {
  const n = ch[0].length;
  const out = new Float32Array(n * ch.length);
  for (let c = 0; c < ch.length; c++) for (let i = 0; i < n; i++) out[i * ch.length + c] = ch[c][i];
  return Buffer.from(out.buffer);
}

/**
 * Input arguments for samples in memory. They go through a file: piping many megabytes into
 * spawnSync now and then blocks for ever.
 */
function rawArgs(ch) {
  const f = path.join(tmpDir(), 'in.f32');
  fs.writeFileSync(f, rawOf(ch));
  return ['-f', 'f32le', '-ar', String(SR), '-ac', String(ch.length), '-i', f];
}

/** Encode channels; the format follows the extension (.m4a, .flac, .wav). */
export function encode(ch, file, { bitrate = '128k' } = {}) {
  const ext = path.extname(file);
  const pre = ['-v', 'error', '-y', ...rawArgs(ch), '-map_metadata', '-1', '-fflags', '+bitexact'];
  if (ext === '.flac') return ffmpeg([...pre, '-sample_fmt', 's16', '-compression_level', '12', file]);
  if (ext === '.wav') return ffmpeg([...pre, '-c:a', 'pcm_f32le', file]);
  const tail = ['-b:a', bitrate, '-movflags', '+faststart', file];
  try {
    return ffmpeg([...pre, '-c:a', 'aac_at', '-aac_at_mode', 'cvbr', ...tail]); // Apple's encoder
  } catch {
    return ffmpeg([...pre, '-c:a', 'aac', ...tail]);
  }
}

function parseEbur(log) {
  const tail = log.slice(log.lastIndexOf('Summary:'));
  const num = (re) => {
    const m = tail.match(re);
    return m ? parseFloat(m[1]) : -Infinity;
  };
  let M = -Infinity;
  for (const m of log.matchAll(/ M:\s*(-?[\d.]+)/g)) M = Math.max(M, parseFloat(m[1]));
  return {
    I: num(/I:\s+(-?[\d.]+|-inf)\s+LUFS/),
    LRA: num(/LRA:\s+(-?[\d.]+)\s+LU/),
    TP: num(/True peak:\s+Peak:\s+(-?[\d.]+|-inf)\s+dBFS/),
    M,
  };
}

/** EBU R128: integrated loudness I, range LRA, true peak TP, highest 400 ms M. */
export function loudness(source) {
  const isFile = typeof source === 'string';
  const args = [...(isFile ? ['-i', source] : rawArgs(source)), '-af', 'ebur128=peak=true', '-f', 'null', '-'];
  return parseEbur(ffmpeg(args).stderr.toString());
}

/** Highest 400 ms loudness of a short effect (padded, so that very short ones measure at all). */
export function momentary(ch) {
  const pad = Math.round(0.5 * SR);
  return loudness(
    ch.map((x) => {
      const y = new Float32Array(x.length + 2 * pad);
      y.set(x, pad);
      return y;
    }),
  ).M;
}

export const hashOf = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10);

/** Deterministic noise source: the same render every time. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pitch in Hz by normalised autocorrelation, looked for within a third of an octave around each hint. */
export function detectPitch(x, hints, from = 0.12, len = 0.35) {
  const a = Math.floor(from * SR);
  const w = Math.min(Math.floor(len * SR), x.length - a - 2000);
  const all = [];
  for (const hz of hints) {
    let best = { hz: 0, r: -1 };
    const lo = Math.floor(SR / (hz * 1.12));
    const hi = Math.ceil(SR / (hz / 1.12));
    const rs = [];
    for (let lag = lo - 1; lag <= hi + 1; lag++) {
      let s = 0;
      let ea = 0;
      let eb = 0;
      for (let i = a; i < a + w; i++) {
        s += x[i] * x[i + lag];
        ea += x[i] * x[i];
        eb += x[i + lag] * x[i + lag];
      }
      rs.push(s / Math.sqrt(ea * eb + 1e-20));
    }
    for (let k = 1; k < rs.length - 1; k++) {
      if (rs[k] < rs[k - 1] || rs[k] < rs[k + 1]) continue;
      const d = (rs[k - 1] - rs[k + 1]) / (2 * (rs[k - 1] - 2 * rs[k] + rs[k + 1]) || 1);
      if (rs[k] > best.r) best = { hz: SR / (lo - 1 + k + d), r: rs[k] };
    }
    all.push(best);
  }
  // two or four periods look as alike as one: of the good ones take the shortest
  const top = Math.max(-1, ...all.map((b) => b.r));
  return all.filter((b) => b.r >= 0.95 * top).reduce((a, b) => (b.hz > a.hz ? b : a), { hz: 0, r: -1 });
}

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const h = size >> 1;
    const cs = new Float64Array(h);
    const sn = new Float64Array(h);
    for (let k = 0; k < h; k++) {
      cs[k] = Math.cos((-2 * Math.PI * k) / size);
      sn[k] = Math.sin((-2 * Math.PI * k) / size);
    }
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < h; k++) {
        const b = i + k + h;
        const tr = re[b] * cs[k] - im[b] * sn[k];
        const ti = re[b] * sn[k] + im[b] * cs[k];
        re[b] = re[i + k] - tr;
        im[b] = im[i + k] - ti;
        re[i + k] += tr;
        im[i + k] += ti;
      }
    }
  }
}

/**
 * Pitch of a struck bar or tine: its strongest partial near one of the hints. (Their overtones are
 * not whole multiples, which fools autocorrelation.) `r` = that partial against the strongest of all.
 */
export function detectBarPitch(x, hints, from = 0.05) {
  const N = 65536;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const a = Math.floor(from * SR);
  const w = Math.min(N, x.length - a);
  for (let i = 0; i < w; i++) re[i] = x[a + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / w));
  fft(re, im);
  const m = (k) => Math.hypot(re[k], im[k]);
  let top = 0;
  for (let k = 60; k < N / 4; k++) top = Math.max(top, m(k));
  let best = { hz: 0, r: -1 };
  for (const hz of hints) {
    for (let k = Math.floor((hz / 1.04) * (N / SR)); k <= Math.ceil(hz * 1.04 * (N / SR)); k++) {
      const v = m(k);
      if (v < m(k - 1) || v < m(k + 1) || v / top <= best.r) continue;
      const [l, c, h] = [m(k - 1), v, m(k + 1)].map((q) => Math.log(q + 1e-20));
      best = { hz: ((k + (l - h) / (2 * (l - 2 * c + h) || 1)) * SR) / N, r: v / top };
    }
  }
  return best;
}
