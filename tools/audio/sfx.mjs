// The effects. Each entry: how it is made, how loud it is next to the music (`level`, LU above
// or below -16 LUFS, highest 400 ms), and how the player treats it (voices, priority, shortest
// gap, ducking). Tuned effects are in C, so chains and stings fit the music.
import { biquad, noise, resample, samples } from './engine.mjs';
import { midiToHz, rng, SR } from './lib.mjs';

const TAU = 2 * Math.PI;
const buf = (s) => new Float32Array(Math.round(s * SR));
/** Mix `x` into `y` from `at` seconds on. */
function put(y, x, at = 0, g = 1) {
  const o = Math.round(at * SR);
  for (let i = 0; i < x.length && o + i < y.length; i++) y[o + i] += x[i] * g;
  return y;
}
function fadeOut(y, s = 0.03) {
  const n = Math.min(y.length, Math.round(s * SR));
  for (let i = 0; i < n; i++) y[y.length - 1 - i] *= i / n;
  return y;
}
/** A tone whose pitch and level are functions of time. */
function tone(seconds, hz, amp, shape = Math.sin) {
  const y = buf(seconds);
  let ph = 0;
  for (let i = 0; i < y.length; i++) {
    const t = i / SR;
    ph += (TAU * hz(t)) / SR;
    y[i] = shape(ph) * amp(t);
  }
  return y;
}
function air(seconds, hz, q, amp, seed) {
  const f = biquad('bandpass', hz, q);
  return noise(Math.round(seconds * SR), rng(seed)).map((v, i) => f(v) * amp(i / SR));
}
function hit(inst, k = 0, semis = 0, seconds = 1) {
  const s = samples(inst)[k];
  return resample(s.x, Math.pow(2, semis / 12), Math.round(seconds * SR));
}
function note(inst, midi, seconds) {
  const set = samples(inst);
  const s = set.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
  return resample(s.x, Math.pow(2, (midi - s.midi) / 12), Math.round(seconds * SR));
}
const decay = (tau, attack = 0.002) => (t) => Math.min(1, t / attack) * Math.exp(-t / tau);

export const effects = {
  /** Small wooden tick for buttons. */
  tap: {
    level: -7, voices: 3, priority: 2, minGapMs: 40,
    render: () => fadeOut(put(put(buf(0.14), hit('wood', 0, 3, 0.14)), tone(0.08, () => midiToHz(84), decay(0.018)), 0, 0.35)),
  },
  /** A die leaves the hand: a light whoosh. */
  throw: {
    level: -7, voices: 2, priority: 3, minGapMs: 80,
    render: () => {
      const y = air(0.32, 1500, 0.7, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.3)), 2), 5);
      put(y, tone(0.25, (t) => 330 + 500 * (t / 0.25), (t) => 0.25 * Math.sin(Math.PI * Math.min(1, t / 0.25))));
      return fadeOut(y);
    },
  },
  /** One roll over an edge: "koro", two wooden knocks. */
  roll: {
    level: -3, voices: 5, priority: 4, minGapMs: 40,
    render: () => {
      const y = buf(0.42);
      put(y, hit('log', 0, 5, 0.3), 0, 0.8);
      put(y, hit('log', 1, 7, 0.3), 0.085, 1);
      put(y, hit('wood', 1, -2, 0.2), 0.085, 0.35);
      return fadeOut(y, 0.08);
    },
  },
  /** A die lands on the island. */
  land: {
    level: -2, voices: 3, priority: 5, minGapMs: 60, duck: { db: -2, holdS: 0.03, releaseS: 0.12 },
    render: () => {
      const y = buf(0.5);
      put(y, hit('cajonlow', 0, 2, 0.5), 0, 1);
      put(y, hit('log', 1, 0, 0.4), 0.004, 0.7);
      return fadeOut(y, 0.12);
    },
  },
  /** The link of a chain: marimba and glockenspiel on C. Play it with `step`. */
  chime: {
    level: -2, voices: 6, priority: 6, minGapMs: 35,
    render: () => {
      const y = buf(0.7);
      put(y, note('marimba', 72, 0.7), 0, 0.9);
      put(y, note('glock', 84, 0.7), 0.004, 0.35);
      return fadeOut(y, 0.25);
    },
  },
  /** A gift is picked. */
  gift: {
    level: 0, voices: 1, priority: 8, minGapMs: 200, duck: { db: -5, holdS: 0.3, releaseS: 0.4 },
    render: () => {
      const y = buf(1.5);
      [72, 76, 79, 84, 88].forEach((m, i) => {
        put(y, note('uke', m - 12, 1), 0.06 * i, 0.6);
        put(y, note('glock', m, 1.1), 0.06 * i, 0.5);
      });
      put(y, air(0.9, 9000, 0.6, decay(0.3, 0.05), 11), 0.2, 0.12);
      return fadeOut(y, 0.5);
    },
  },
  /** Fever starts: up the marimba, then the whole band's downbeat. */
  fever: {
    level: 2, voices: 1, priority: 10, minGapMs: 500, duck: { db: -9, holdS: 0.45, releaseS: 0.5 },
    render: () => {
      const y = buf(2.1);
      [67, 72, 74, 76, 79, 84, 88].forEach((m, i) => put(y, note('marimba', m, 0.6), 0.055 * i, 0.8));
      for (const m of [72, 76, 79, 84]) put(y, note('uke', m, 1.4), 0.42, 0.5);
      put(y, note('glock', 96, 1.4), 0.42, 0.5);
      put(y, hit('kick', 0, 0, 0.9), 0.42, 1);
      put(y, hit('crash', 0, 0, 1.6), 0.42, 0.45);
      put(y, hit('clap', 0, 0, 0.4), 0.42, 0.5);
      return fadeOut(y, 0.5);
    },
  },
  /** Win: a short tune with a full stop. */
  win: {
    level: 1, voices: 1, priority: 10, minGapMs: 1000, duck: { db: -12, holdS: 1.6, releaseS: 0.8 },
    render: () => {
      const y = buf(2.9);
      const mel = [[79, 0], [79, 0.13], [79, 0.26], [84, 0.4], [83, 0.66], [84, 0.8], [88, 1.06]];
      for (const [m, at] of mel) {
        put(y, note('marimba', m, 1.4), at, 0.9);
        put(y, note('glock', m + 12, 1.6), at, 0.3);
      }
      for (const [at, c] of [[0, [60, 64, 67]], [0.4, [65, 69, 72]], [0.66, [67, 71, 74]], [1.06, [60, 67, 72, 76]]]) for (const m of c) put(y, note('uke', m, 1.6), at, 0.5);
      for (const at of [0, 0.4, 0.66, 1.06]) put(y, hit('cajonlow', 0, 0, 0.6), at, 0.7);
      put(y, hit('clap', 1, 0, 0.4), 1.06, 0.5);
      put(y, hit('crash', 0, 2, 1.6), 1.06, 0.3);
      return fadeOut(y, 0.9);
    },
  },
  /** Lose: three steps down and a hollow knock. Short, and not cruel. */
  lose: {
    level: -2, voices: 1, priority: 10, minGapMs: 1000, duck: { db: -12, holdS: 1.0, releaseS: 0.8 },
    render: () => {
      const y = buf(1.7);
      [[76, 0], [74, 0.22], [71, 0.44], [68, 0.7]].forEach(([m, at]) => {
        put(y, note('marimba', m - 5, 1), at, 0.8);
        put(y, note('uke', m - 17, 1), at, 0.4);
      });
      put(y, hit('log', 1, -4, 0.8), 0.98, 0.7);
      return fadeOut(y, 0.4);
    },
  },
};
