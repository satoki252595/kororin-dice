// The offline instrument rack: samplers, a few synth voices, buses, reverb and mastering.
//
// Everything is written into CIRCULAR buffers of exactly one loop: a note or a reverb tail that
// rings past the end continues at the beginning, so every loop is seamless by construction.
// All randomness is seeded: the same source gives the same samples.
import fs from 'node:fs';
import path from 'node:path';
import { dbToGain, decode, fft, loudness, midiToHz, rng, ROOT, SR } from './lib.mjs';

const SAMPLES = path.join(ROOT, 'tools/audio/samples');
const TAU = 2 * Math.PI;

// ---------------------------------------------------------------- samples

let index = null;
const cache = new Map();
/** The recordings of one instrument: [{ x: Float32Array, midi? }]. */
export function samples(inst) {
  if (!cache.has(inst)) {
    index ??= JSON.parse(fs.readFileSync(path.join(SAMPLES, 'samples.json'), 'utf8')).instruments;
    if (!index[inst]) throw new Error(`no samples for ${inst}`);
    cache.set(inst, index[inst].map((e) => ({ midi: e.midi, x: decode(path.join(SAMPLES, e.file), { channels: 1 })[0] })));
  }
  return cache.get(inst);
}

/** Read `x` at a moving rate with 4-point Hermite interpolation. `rateAt(i)` may be a number. */
export function resample(x, rateAt, n) {
  const y = new Float32Array(n);
  const fixed = typeof rateAt === 'number' ? rateAt : 0;
  let p = 0;
  for (let i = 0; i < n; i++) {
    const k = Math.floor(p);
    if (k + 2 >= x.length) break;
    const f = p - k;
    const a = k > 0 ? x[k - 1] : 0;
    const b = x[k];
    const c = x[k + 1];
    const d = x[k + 2];
    const c1 = 0.5 * (c - a);
    const c2 = a - 2.5 * b + 2 * c - 0.5 * d;
    const c3 = 0.5 * (d - a) + 1.5 * (b - c);
    y[i] = ((c3 * f + c2) * f + c1) * f + b;
    p += fixed || rateAt(i);
  }
  return y;
}

// ---------------------------------------------------------------- song: time and buses

const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/** 'c#5' -> 73 (c4 = 60). */
export function midi(name) {
  const m = /^([a-g])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/**
 * One line of melody: 'a5:6 c6:2 r:4 d6:4^f6' = note:length in 16ths, r = rest, ^x = a short
 * grace note before it. Bars may be separated by '|', which checks that each has 16 sixteenths.
 */
export function line(text, startBar = 0, barLen = 16) {
  const out = [];
  let pos = startBar * barLen;
  text.split('|').forEach((bar, i, all) => {
    const from = pos;
    for (const tok of bar.trim().split(/\s+/).filter(Boolean)) {
      const m = /^([a-gr][#b]?-?\d?):(\d+)(?:\^(\S+))?$/.exec(tok);
      if (!m) throw new Error(`bad token ${tok}`);
      const len = Number(m[2]);
      if (m[1] !== 'r') out.push({ pos, len, midi: midi(m[1]), grace: m[3] ? midi(m[3]) : null });
      pos += len;
    }
    if (all.length > 1 && pos - from !== barLen) throw new Error(`bar ${startBar + i + 1} has ${pos - from} sixteenths: ${bar}`);
  });
  return out;
}

export class Song {
  constructor({ bpm, bars, beatsPerBar = 4, swing = 0, seed = 1 }) {
    Object.assign(this, { bpm, bars, beatsPerBar, swing });
    this.steps = bars * beatsPerBar * 4;
    this.stepLen = (60 / bpm / 4) * SR;
    this.length = Math.round(this.steps * this.stepLen);
    if (Math.abs(this.length - this.steps * this.stepLen) > 1e-6) throw new Error(`${bars} bars at ${bpm} bpm are not a whole number of samples`);
    this.buses = new Map();
    this.level = new Map(); // measured loudness of finished buses
    this.rand = rng(seed);
  }

  /** Sample position of a 16th; `swing` (0..0.33) delays every second one. */
  at(step) {
    const s = Math.floor(step);
    const f = step - s;
    const sw = (k) => (((k % 2) + 2) % 2 === 1 ? this.swing : 0);
    return (s + sw(s) + f * (1 + sw(s + 1) - sw(s))) * this.stepLen;
  }

  bus(name) {
    if (!this.buses.has(name)) this.buses.set(name, [new Float32Array(this.length), new Float32Array(this.length)]);
    return this.buses.get(name);
  }

  /** Add a mono voice; `pan` -1..1, equal power. Positions wrap round the loop. */
  add(bus, x, startSample, gain = 1, pan = 0) {
    const [l, r] = this.bus(bus);
    const n = this.length;
    const a = ((pan + 1) * Math.PI) / 4;
    const gl = gain * Math.cos(a) * Math.SQRT2;
    const gr = gain * Math.sin(a) * Math.SQRT2;
    let p = ((Math.round(startSample) % n) + n) % n;
    for (let i = 0; i < x.length; i++) {
      l[p] += x[i] * gl;
      r[p] += x[i] * gr;
      if (++p === n) p = 0;
    }
  }

  /** Small human differences in time (ms) and strength. */
  human(ms = 5) {
    return (this.rand() + this.rand() - 1) * ms * 0.001 * SR;
  }

  // -------------------------------------------------------------- playing

  /**
   * Percussion from recordings. `pattern`: 16 characters a bar, '.' or a strength 1..9; an array
   * gives one string per bar.
   */
  drums(bus, inst, pattern, { from = 0, bars = null, gain = 1, pan = 0, tune = 0, ms = 4, spread = 0 } = {}) {
    const set = samples(inst);
    const list = Array.isArray(pattern) ? pattern : [pattern];
    const n = bars ?? list.length;
    let hit = 0;
    for (let b = 0; b < n; b++) {
      const p = list[b % list.length].replace(/\s/g, '');
      if (p.length !== 16) throw new Error(`pattern needs 16 steps: ${p}`);
      for (let s = 0; s < 16; s++) {
        if (p[s] === '.') continue;
        const v = Number(p[s]) / 9;
        const smp = set[hit++ % set.length];
        const rate = Math.pow(2, (tune + (this.rand() - 0.5) * 0.25) / 12);
        const y = resample(smp.x, rate, Math.floor(smp.x.length / rate));
        // soft hits are darker as well as quieter
        if (v < 0.75) onePoleLow(y, 1200 + 14000 * v * v);
        this.add(bus, y, this.at((from + b) * 16 + s) + this.human(ms), gain * Math.pow(v, 1.4) * (0.94 + 0.12 * this.rand()), pan + (this.rand() - 0.5) * spread);
      }
    }
  }

  /** One note of a pitched instrument from recordings (plucked or struck: it rings by itself). */
  pluck(bus, inst, note, step, { len = 4, gain = 1, pan = 0, vel = 1, ms = 5, release = 0.12, bright = 1 } = {}) {
    const set = samples(inst);
    let best = set[0];
    for (const s of set) if (Math.abs(s.midi - note) < Math.abs(best.midi - note)) best = s;
    const rate = Math.pow(2, (note - best.midi) / 12);
    const hold = Math.round(len * this.stepLen);
    const rel = Math.round(release * SR);
    const y = resample(best.x, rate, Math.min(hold + rel, Math.floor(best.x.length / rate)));
    for (let i = hold; i < y.length; i++) y[i] *= Math.exp((-5 * (i - hold)) / rel);
    if (vel < 0.95 || bright < 1) onePoleLow(y, (1500 + 13000 * vel * vel) * bright);
    this.add(bus, y, this.at(step) + this.human(ms), gain * vel, pan);
  }

  /**
   * A blown line from sustained recordings: tongued starts, late vibrato, small scoops into long
   * notes, breath noise, and grace notes, so that it sounds played and not typed.
   */
  blow(bus, inst, notes, { gain = 1, pan = 0, transpose = 0, vibrato = 0.22, breath = 0.05, ms = 6 } = {}) {
    const set = samples(inst);
    const one = (note, startSample, durSamples, vel, scoop) => {
      let best = set[0];
      for (const s of set) if (Math.abs(s.midi - note) < Math.abs(best.midi - note)) best = s;
      const base = note - best.midi;
      const rel = Math.round(0.05 * SR);
      const n = durSamples + rel;
      const vf = 5.1 + 0.5 * this.rand();
      const y = resample(
        best.x,
        (i) => {
          const t = i / SR;
          const vib = vibrato * Math.min(1, Math.max(0, (t - 0.22) / 0.25)) * Math.sin(TAU * vf * t);
          const sc = scoop * Math.exp(-t / 0.035);
          return Math.pow(2, (base + vib - sc) / 12);
        },
        n,
      );
      const hz = midiToHz(note);
      const br = noise(n, this.rand);
      const bp = biquad('bandpass', Math.min(9000, hz * 2.2), 0.9);
      for (let i = 0; i < n; i++) {
        const t = i / SR;
        let e = Math.min(1, t / 0.012) * (0.86 + 0.14 * Math.min(1, t / 0.18));
        if (i > durSamples) e *= 0.5 + 0.5 * Math.cos((Math.PI * (i - durSamples)) / rel);
        const trem = 1 + 0.06 * Math.min(1, Math.max(0, (t - 0.25) / 0.3)) * Math.sin(TAU * vf * t + 0.6);
        y[i] = (y[i] * trem + bp(br[i]) * breath * (1 + 2.5 * Math.exp(-t / 0.03))) * e;
      }
      this.add(bus, y, startSample, gain * vel, pan);
    };
    for (const v of notes) {
      const start = this.at(v.pos) + this.human(ms);
      const dur = this.at(v.pos + v.len) - this.at(v.pos);
      const strong = v.pos % 8 === 0 ? 1 : v.pos % 4 === 0 ? 0.94 : 0.86;
      const g = v.grace === null || v.grace === undefined ? 0 : Math.round(0.055 * SR);
      if (g) one(v.grace + transpose, start - g * 0.35, g, strong * 0.8, 0);
      one(v.midi + transpose, start + g * 0.65, Math.round(dur * (v.len <= 2 ? 0.82 : 0.95) - g * 0.65), strong, v.len >= 6 ? 0.7 : 0.25);
    }
  }

  /** A round electric bass: two sines and a soft pluck, slightly driven. */
  bass(bus, note, step, len, { gain = 1, vel = 1, drive = 1.6, ms = 4 } = {}) {
    const hz = midiToHz(note);
    const n = Math.round(this.at(step + len) - this.at(step)) + Math.round(0.05 * SR);
    const y = new Float32Array(n);
    const lp = biquad('lowpass', 1100, 0.7);
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      const ph = TAU * hz * t + 1.1 * Math.exp(-t / 0.05) * Math.sin(TAU * hz * 2 * t);
      const body = Math.sin(ph) + 0.35 * Math.sin(2 * ph) * Math.exp(-t / 0.35) + 0.12 * Math.sin(3 * ph) * Math.exp(-t / 0.12);
      const env = Math.min(1, t / 0.004) * (0.55 + 0.45 * Math.exp(-t / 0.18)) * Math.min(1, (n - i) / (0.045 * SR));
      y[i] = lp(Math.tanh(body * env * drive * vel) / Math.tanh(drive));
    }
    this.add(bus, y, this.at(step) + this.human(ms), gain * vel, 0);
  }

  /** A soft chord behind everything: detuned saws under a low-pass that opens a little. */
  pad(bus, notes, step, len, { gain = 1, cutoff = 1100, width = 0.7, attack = 0.12, release = 0.25 } = {}) {
    const n = Math.round(this.at(step + len) - this.at(step) + release * SR);
    for (const [k, note] of notes.entries()) {
      for (const [side, cents] of [[-1, -7], [1, 6]]) {
        const hz = midiToHz(note + cents / 100);
        const y = new Float32Array(n);
        const lp1 = biquad('lowpass', cutoff, 0.6);
        const lp2 = biquad('lowpass', cutoff * 1.4, 0.6);
        let ph = this.rand();
        const inc = hz / SR;
        for (let i = 0; i < n; i++) {
          ph += inc;
          if (ph >= 1) ph -= 1;
          const t = i / SR;
          const env = Math.min(1, t / attack) * Math.min(1, (n - i) / (release * SR));
          y[i] = lp2(lp1(2 * ph - 1 - polyBlep(ph, inc))) * env;
        }
        this.add(bus, y, this.at(step), (gain * 0.3) / Math.sqrt(notes.length), side * width * (0.6 + 0.4 * (k / notes.length)));
      }
    }
  }

  // -------------------------------------------------------------- mixing

  /**
   * Sum buses: { fue: { lu: 0, verb: 0.3, auto: [0, 0, 2, -40] } }. `lu` is how loud a bus is
   * while it plays, in LU against the others (0 = the lead), whatever its raw level. `auto`
   * rides the gain (dB) over equal parts of the loop, one value a part: that is the arrangement.
   */
  mix(levels, { room }) {
    const out = [new Float32Array(this.length), new Float32Array(this.length)];
    const send = [new Float32Array(this.length), new Float32Array(this.length)];
    for (const [name, v] of Object.entries(levels)) {
      const { lu, verb = 0.15, auto = [0] } = v;
      if (!this.buses.has(name)) throw new Error(`no bus ${name}`);
      if (!this.level.has(name)) this.level.set(name, loudness(this.buses.get(name)).I);
      const g = dbToGain(lu - 20 - this.level.get(name));
      const ride = autoGain(auto, this.length);
      this.buses.get(name).forEach((x, c) => {
        const o = out[c];
        const s = send[c];
        for (let i = 0; i < x.length; i++) {
          const w = x[i] * g * ride[i];
          o[i] += w;
          s[i] += w * verb;
        }
      });
    }
    const wet = send.map((x, c) => convolveCircular(x, room[c]));
    for (let c = 0; c < 2; c++) for (let i = 0; i < this.length; i++) out[c][i] += wet[c][i];
    return out;
  }
}

/** A gain curve from one dB value a part, with 60 ms ramps at the borders, circular. */
function autoGain(parts, n) {
  const y = new Float32Array(n);
  const len = n / parts.length;
  const ramp = 0.06 * SR;
  const g = parts.map(dbToGain);
  for (let i = 0; i < n; i++) {
    const p = Math.floor(i / len);
    const into = i - p * len;
    const prev = g[(p + parts.length - 1) % parts.length];
    y[i] = into < ramp ? prev + ((g[p] - prev) * into) / ramp : g[p];
  }
  return y;
}

/** Notes of a chord (pitch classes, root first) from `low` upwards. */
export function voicing(pcs, low, count) {
  const out = [];
  for (let m = low; out.length < count; m++) if (pcs.includes(((m % 12) + 12) % 12)) out.push(m);
  return out;
}

/** The nearest note of `pcs` at or above `low` for the root (first pitch class). */
export function rootAbove(pcs, low) {
  let m = low;
  while (((m % 12) + 12) % 12 !== pcs[0]) m++;
  return m;
}

// ---------------------------------------------------------------- DSP

function polyBlep(p, inc) {
  if (p < inc) {
    const t = p / inc;
    return t + t - t * t - 1;
  }
  if (p > 1 - inc) {
    const t = (p - 1) / inc;
    return t * t + t + t + 1;
  }
  return 0;
}

export function noise(n, rand) {
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = 2 * rand() - 1;
  return y;
}

export function onePoleLow(y, hz) {
  const a = Math.exp((-TAU * Math.min(hz, SR * 0.45)) / SR);
  let z = 0;
  for (let i = 0; i < y.length; i++) y[i] = z = y[i] * (1 - a) + z * a;
  return y;
}

/** RBJ biquad as a function sample -> sample. */
export function biquad(type, hz, q = 0.707, db = 0) {
  const w = (TAU * Math.min(hz, SR * 0.47)) / SR;
  const cs = Math.cos(w);
  const al = Math.sin(w) / (2 * q);
  const A = Math.pow(10, db / 40);
  const S = 2 * Math.sqrt(A) * al;
  const c = {
    lowpass: () => [(1 - cs) / 2, 1 - cs, (1 - cs) / 2, 1 + al, -2 * cs, 1 - al],
    highpass: () => [(1 + cs) / 2, -(1 + cs), (1 + cs) / 2, 1 + al, -2 * cs, 1 - al],
    bandpass: () => [al, 0, -al, 1 + al, -2 * cs, 1 - al],
    peak: () => [1 + al * A, -2 * cs, 1 - al * A, 1 + al / A, -2 * cs, 1 - al / A],
    lowshelf: () => [A * (A + 1 - (A - 1) * cs + S), 2 * A * (A - 1 - (A + 1) * cs), A * (A + 1 - (A - 1) * cs - S), A + 1 + (A - 1) * cs + S, -2 * (A - 1 + (A + 1) * cs), A + 1 + (A - 1) * cs - S],
    highshelf: () => [A * (A + 1 + (A - 1) * cs + S), -2 * A * (A - 1 + (A + 1) * cs), A * (A + 1 + (A - 1) * cs - S), A + 1 - (A - 1) * cs + S, 2 * (A - 1 - (A + 1) * cs), A + 1 - (A - 1) * cs - S],
  }[type]();
  const [b0, b1, b2, a0, a1, a2] = c;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** Run filters over a circular buffer: one lap to settle, one lap to keep. */
export function eq(ch, filters) {
  for (const x of ch) {
    for (const f of filters) {
      const b = biquad(...f);
      const settle = Math.min(x.length, SR);
      for (let i = x.length - settle; i < x.length; i++) b(x[i]);
      for (let i = 0; i < x.length; i++) x[i] = b(x[i]);
    }
  }
  return ch;
}

/** A stereo room: early reflections, then noise that decays and darkens. */
export function room({ seconds = 1, bright = 6000, pre = 0.012, early = 0.5, seed = 7 }) {
  const n = Math.round(seconds * 1.15 * SR);
  return [0, 1].map((c) => {
    const rand = rng(seed + 101 * c);
    const y = new Float32Array(n);
    const p = Math.round(pre * SR);
    let z = 0;
    for (let i = p; i < n; i++) {
      const t = (i - p) / SR;
      const a = Math.exp((-TAU * (900 + (bright - 900) * Math.exp((-3 * t) / seconds))) / SR);
      z = (2 * rand() - 1) * (1 - a) + z * a;
      y[i] = z * Math.exp((-6.9 * t) / seconds) * Math.min(1, t / 0.008);
    }
    for (let k = 0; k < 7; k++) y[p + Math.round((0.004 + 0.045 * rand()) * SR)] += early * (rand() > 0.5 ? 1 : -1) * 0.25 * (1 - k / 9);
    let e = 0;
    for (const v of y) e += v * v;
    const g = 1 / Math.sqrt(e);
    return y.map((v) => v * g);
  });
}

export function convolveCircular(x, ir) {
  const N = 131072;
  const B = N - ir.length;
  const out = new Float32Array(x.length);
  const hr = new Float64Array(N);
  const hi = new Float64Array(N);
  hr.set(ir);
  fft(hr, hi);
  for (let s = 0; s < x.length; s += B) {
    const n = Math.min(B, x.length - s);
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < n; i++) re[i] = x[s + i];
    fft(re, im);
    for (let k = 0; k < N; k++) {
      const a = re[k] * hr[k] - im[k] * hi[k];
      // the inverse transform by swapping real and imaginary parts
      im[k] = re[k] * hi[k] + im[k] * hr[k];
      re[k] = a;
    }
    fft(im, re);
    for (let i = 0; i < n + ir.length - 1; i++) out[(s + i) % x.length] += re[i] / N;
  }
  return out;
}

/**
 * Soft-knee compressor on a circular stereo buffer. The buffer is first brought to an RMS of
 * `level` dBFS, so that the threshold means the same thing whatever came in.
 */
export function compress(ch, { level = -20, threshold = -14, ratio = 2, attack = 0.01, release = 0.15, makeup = 0 } = {}) {
  const n = ch[0].length;
  let e = 0;
  for (const x of ch) for (let i = 0; i < n; i++) e += x[i] * x[i];
  const pre = dbToGain(level) / Math.sqrt(e / (2 * n) + 1e-12);
  for (const x of ch) for (let i = 0; i < n; i++) x[i] *= pre;
  const at = Math.exp(-1 / (attack * SR));
  const rl = Math.exp(-1 / (release * SR));
  let env = 0;
  const lap = (write) => {
    for (let i = 0; i < n; i++) {
      const p = Math.max(Math.abs(ch[0][i]), Math.abs(ch[1][i]));
      env = p > env ? p + (env - p) * at : p + (env - p) * rl;
      if (!write) continue;
      const over = 20 * Math.log10(env + 1e-9) - threshold;
      const gr = over <= -4 ? 0 : over >= 4 ? over * (1 - 1 / ratio) : (((over + 4) * (over + 4)) / 16) * (1 - 1 / ratio);
      const g = dbToGain(makeup - gr);
      ch[0][i] *= g;
      ch[1][i] *= g;
    }
  };
  lap(false);
  lap(true);
  return ch;
}

/** Make a stereo bus wider (>1) or narrower (<1). */
export function widen(ch, k) {
  for (let i = 0; i < ch[0].length; i++) {
    const m = 0.5 * (ch[0][i] + ch[1][i]);
    const s = 0.5 * k * (ch[0][i] - ch[1][i]);
    ch[0][i] = m + s;
    ch[1][i] = m - s;
  }
  return ch;
}

/** Look-ahead peak limiter on a circular buffer; the gain curve is as seamless as the loop. */
function limit(ch, gain, ceilingDb) {
  const n = ch[0].length;
  const ceil = dbToGain(ceilingDb);
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(ch[0][i]), Math.abs(ch[1][i])) * gain;
    g[i] = p > ceil ? ceil / p : 1;
  }
  const rel = Math.exp(-1 / (0.1 * SR));
  const att = Math.exp(-1 / (0.0015 * SR));
  for (let i = 1; i < 2 * n; i++) g[i % n] = Math.min(g[i % n], 1 - (1 - g[(i - 1) % n]) * rel);
  for (let i = 2 * n - 2; i >= 0; i--) g[i % n] = Math.min(g[i % n], 1 - (1 - g[(i + 1) % n]) * att);
  let min = 1;
  for (const v of g) min = Math.min(min, v);
  return { ch: ch.map((x) => x.map((v, i) => v * gain * g[i])), reductionDb: -20 * Math.log10(min) };
}

const twice = (x) => {
  const y = new Float32Array(2 * x.length);
  y.set(x);
  y.set(x, x.length);
  return y;
};

/** Bring a loop to `lufs` with peaks under `ceilingDb`. Measured on the loop played twice. */
export function master(ch, { lufs = -16, ceilingDb = -2 } = {}) {
  let db = lufs - loudness(ch.map(twice)).I;
  let r = null;
  for (let k = 0; k < 4; k++) {
    r = limit(ch, dbToGain(db), ceilingDb);
    const err = lufs - loudness(r.ch.map(twice)).I;
    if (Math.abs(err) < 0.05) break;
    db += err;
  }
  return r;
}
