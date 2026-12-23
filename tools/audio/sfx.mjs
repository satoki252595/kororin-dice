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

const mix = (seconds, parts, fade = 0.08) => {
  const y = buf(seconds);
  for (const [x, at = 0, g = 1] of parts) put(y, x, at, g);
  return fadeOut(y, fade);
};
/** A soft rounded bubble: a sine that slides up quickly. */
const bubble = (hz, seconds = 0.12, up = 0.7) => tone(seconds, (t) => hz * (1 + up * Math.min(1, t / 0.05)), decay(seconds / 3.2));
/** A short rush of air that rises or falls. */
const rush = (seconds, from, to, amp, seed) => {
  const f = [0, 1, 2, 3].map((k) => biquad('bandpass', from * Math.pow(to / from, k / 3), 0.8));
  return noise(Math.round(seconds * SR), rng(seed)).map((v, i) => {
    const p = i / (seconds * SR), k = p * 3;
    let s = 0;
    f.forEach((q, j) => (s += q(v) * Math.max(0, 1 - Math.abs(k - j))));
    return s * amp * Math.pow(Math.sin(Math.PI * Math.min(1, p)), 1.5);
  });
};
const chord = (inst, notes, seconds, g = 1, spread = 0.012) => notes.map((m, i) => [note(inst, m, seconds), i * spread, g]);

export const effects = {
  /** Small wooden tick for buttons. */
  tap: { level: -7, voices: 3, priority: 2, minGapMs: 40, render: () => mix(0.14, [[hit('wood', 0, 3, 0.14)], [tone(0.08, () => midiToHz(84), decay(0.018)), 0, 0.35]], 0.03) },
  /** The title is tapped: up and away. */
  start: { level: -1, voices: 1, priority: 8, minGapMs: 300, render: () => mix(1.2, [...[67, 72, 76].map((m, i) => [note('marimba', m, 0.8), i * 0.07, 0.9]), [note('marimba', 84, 1), 0.24, 1], [note('glock', 84, 1), 0.24, 0.4], [hit('clap', 0, 0, 0.3), 0.24, 0.4]], 0.4) },
  /** A die is picked up: a small "myu". */
  pick: { level: -6, voices: 3, priority: 3, minGapMs: 40, render: () => mix(0.16, [[bubble(520, 0.15, 0.5)], [hit('wood', 1, 6, 0.1), 0, 0.3]], 0.04) },
  /** The aimed die moves to another cell: hardly there. */
  aim: { level: -16, voices: 3, priority: 1, minGapMs: 35, render: () => mix(0.07, [[hit('wood', 0, 8, 0.07)]], 0.03) },
  /** It would pop something here: a glassy ping. Play it with `step` = how many. */
  aimhit: { level: -11, voices: 3, priority: 2, minGapMs: 45, render: () => mix(0.35, [[note('kalimba', 72, 0.35)], [hit('wood', 0, 8, 0.06), 0, 0.4]], 0.15) },
  /** A mushroom throws the ring back: "boyon". */
  boing: { level: -3, voices: 3, priority: 5, minGapMs: 50, render: () => mix(0.55, [[tone(0.5, (t) => 190 + 330 * Math.min(1, t / 0.09) + 46 * Math.sin(TAU * 13 * t) * Math.exp(-t / 0.18), decay(0.15, 0.004)), 0, 0.9], [hit('log', 0, 5, 0.3), 0, 0.6], [note('marimba', 67, 0.4), 0.06, 0.5]], 0.15) },
  /** Who sits on ice stays: "kin". */
  ice: { level: -7, voices: 2, priority: 3, minGapMs: 80, render: () => mix(0.7, [[note('glock', 91, 0.7), 0, 0.7], [note('glock', 96, 0.6), 0.03, 0.4], [air(0.16, 7800, 1.4, decay(0.035), 61), 0, 0.25]], 0.35) },
  /** The rainbow of a candy cell. */
  candy: { level: -4, voices: 2, priority: 5, minGapMs: 120, render: () => mix(0.95, [...[72, 76, 79, 83, 86, 88].map((m, i) => [note('kalimba', m, 0.7), i * 0.045, 0.7]), [note('glock', 91, 0.7), 0.27, 0.4]], 0.35) },
  /** The pinwheels turn their ring. */
  whirl: { level: -5, voices: 1, priority: 4, minGapMs: 150, render: () => mix(0.7, [[rush(0.6, 600, 2400, 0.8, 71)], ...[0, 0.07, 0.15, 0.24, 0.35].map((at, i) => [hit('wood', i % 2, 4 + i, 0.12), at, 0.6 - i * 0.08]), [note('marimba', 74, 0.4), 0.3, 0.5]], 0.2) },
  /** The row of the cloud drifts on. */
  wind: { level: -6, voices: 1, priority: 4, minGapMs: 150, render: () => mix(0.85, [[rush(0.8, 380, 1500, 1, 81)], [note('ocarina', 79, 0.5), 0.12, 0.25], [note('ocarina', 84, 0.5), 0.28, 0.25]], 0.3) },
  cancel: { level: -9, voices: 1, priority: 2, minGapMs: 80, render: () => mix(0.18, [[tone(0.16, (t) => 520 - 1300 * t, decay(0.06)), 0, 0.8]], 0.05) },
  /** Out of the hand. */
  whoosh: { level: -7, voices: 2, priority: 3, minGapMs: 80, render: () => mix(0.34, [[rush(0.33, 700, 2600, 1, 5)], [tone(0.28, (t) => 300 + 900 * t, (t) => 0.22 * Math.sin(Math.PI * Math.min(1, t / 0.28)))]], 0.05) },
  /** A die lands on the lawn: "don". */
  land: { level: -2, voices: 3, priority: 5, minGapMs: 60, duck: { db: -2, holdS: 0.03, releaseS: 0.12 }, render: () => mix(0.5, [[hit('cajonlow', 0, 2, 0.5)], [hit('log', 1, 0, 0.4), 0.004, 0.6], [tone(0.2, (t) => 60 + 90 * Math.exp(-t / 0.04), decay(0.07)), 0, 0.5], [hit('cajonhigh', 0, -3, 0.3), 0, 0.6], [hit('wood', 0, -5, 0.2), 0, 0.5]], 0.12) },
  /** A neighbour rolls to its next number. `step` = the number. */
  flip: { level: -6, voices: 6, priority: 2, minGapMs: 18, render: () => mix(0.2, [[hit('log', 0, 9, 0.16), 0, 0.8], [note('marimba', 72, 0.18), 0.012, 0.6]], 0.08) },
  /** A family pops: a round bubble on the beat of a marimba and a glockenspiel. Climbs with the chain. */
  pop: {
    level: 1.5, voices: 5, priority: 7, minGapMs: 50, duck: { db: -4, holdS: 0.05, releaseS: 0.18 },
    render: () => mix(0.8, [[bubble(420, 0.14, 1.2), 0, 0.9], [bubble(620, 0.12, 1.1), 0.045, 0.6], [bubble(800, 0.1, 1), 0.085, 0.45], [note('marimba', 72, 0.8), 0, 0.9], [note('marimba', 79, 0.6), 0.03, 0.4], [note('glock', 84, 0.8), 0.004, 0.3]], 0.3),
  },
  /** A big pop or a king's step under it. */
  boom: { level: 0, voices: 2, priority: 6, minGapMs: 90, duck: { db: -4, holdS: 0.08, releaseS: 0.25 }, render: () => mix(0.7, [[hit('kick', 0, -1, 0.5), 0, 0.35], [tone(0.35, (t) => 70 + 110 * Math.exp(-t / 0.05), decay(0.09)), 0, 0.3], [hit('cajonhigh', 0, -4, 0.5), 0, 1.6], [hit('log', 0, -2, 0.6), 0.004, 1.3], [hit('log', 1, 3, 0.5), 0.008, 0.8], [hit('snare', 0, -3, 0.4), 0, 0.8], [hit('crash', 0, 5, 0.7), 0.01, 0.22]], 0.25) },
  /** A petal reaches its flower. `step` = petals. */
  petal: { level: -6, voices: 5, priority: 4, minGapMs: 40, render: () => mix(0.6, [[note('glock', 84, 0.6), 0, 0.7], [note('kalimba', 72, 0.5), 0.002, 0.5]], 0.3) },
  /** A flower opens. */
  open: { level: 0, voices: 2, priority: 7, minGapMs: 120, duck: { db: -3, holdS: 0.1, releaseS: 0.3 }, render: () => mix(1.4, [...chord('uke', [60, 67, 72, 76], 1.2, 0.5, 0.03), ...[84, 88, 91].map((m, i) => [note('glock', m, 1), 0.05 * i, 0.5]), [air(0.7, 8500, 0.6, decay(0.22, 0.05), 11), 0.04, 0.12]], 0.5) },
  /** Nothing popped, but the flower got water: two soft drops. */
  miss: { level: -7, voices: 1, priority: 4, minGapMs: 150, render: () => mix(0.4, [[bubble(700, 0.13, 0.6)], [bubble(520, 0.14, 0.6), 0.12, 0.8]], 0.1) },
  /** New creatures fall in. */
  refill: { level: -10, voices: 1, priority: 2, minGapMs: 120, render: () => mix(0.6, [0, 0.07, 0.13, 0.2, 0.26, 0.33].map((at, i) => [hit('log', i % 2, 5 + i, 0.16), at, 0.8 - i * 0.07]), 0.12) },
  /** A gift's icon jumps because it worked. */
  work: { level: -5, voices: 3, priority: 5, minGapMs: 55, render: () => mix(0.5, [[note('kalimba', 79, 0.5), 0, 0.8], [note('kalimba', 84, 0.5), 0.05, 0.9], [hit('tamb', 0, 3, 0.2), 0.05, 0.25]], 0.2) },
  /** The flowers begin to count. */
  bloom: { level: 0, voices: 1, priority: 8, minGapMs: 300, duck: { db: -5, holdS: 0.4, releaseS: 0.6 }, render: () => mix(1.5, [[rush(0.6, 500, 5000, 0.5, 21)], ...[60, 64, 67, 72, 76].map((m, i) => [note('uke', m, 1), 0.04 * i, 0.5]), ...[72, 76, 79, 84].map((m, i) => [note('kalimba', m, 1), 0.1 + 0.05 * i, 0.5])], 0.5) },
  /** One step of the count; every step is higher. */
  step: { level: -2, voices: 5, priority: 6, minGapMs: 28, render: () => mix(0.45, [[note('marimba', 72, 0.45), 0, 0.9], [note('glock', 84, 0.45), 0, 0.35], [hit('clap', 1, 5, 0.12), 0, 0.12]], 0.2) },
  /** The goal is passed. */
  goal: { level: 1, voices: 1, priority: 9, minGapMs: 400, duck: { db: -4, holdS: 0.15, releaseS: 0.4 }, render: () => mix(1.2, [[hit('kick', 0, 0, 0.6)], [hit('clap', 0, 0, 0.4), 0, 0.6], ...chord('marimba', [72, 76, 79, 84], 1, 0.6, 0.004), [note('glock', 96, 1), 0.01, 0.4], [hit('crash', 0, 3, 1), 0, 0.22]], 0.4) },
  /** Island cleared. */
  clear: {
    level: 1, voices: 1, priority: 10, minGapMs: 800, duck: { db: -9, holdS: 0.9, releaseS: 0.7 },
    render: () => {
      const mel = [[79, 0], [84, 0.12], [88, 0.24], [86, 0.42], [88, 0.54], [91, 0.72]];
      return mix(2.2, [...mel.flatMap(([m, at]) => [[note('marimba', m, 1.2), at, 0.9], [note('glock', m, 1.3), at, 0.35]]), ...[[0, [60, 64, 67]], [0.42, [65, 69, 72]], [0.72, [60, 67, 72, 76]]].flatMap(([at, c]) => c.map((m) => [note('uke', m, 1.3), at, 0.45])), [hit('kick', 0, 0, 0.5), 0, 0.8], [hit('kick', 0, 0, 0.6), 0.72, 1], [hit('clap', 1, 0, 0.4), 0.72, 0.6], [hit('crash', 0, 2, 1.4), 0.72, 0.3]], 0.7);
    },
  },
  /** A spare die goes up as a firework. `step` = which one. */
  firework: { level: -1, voices: 4, priority: 7, minGapMs: 60, render: () => mix(0.9, [[hit('cajonlow', 0, 4, 0.4), 0, 0.8], [air(0.7, 5200, 0.5, (t) => decay(0.18)(t) * (0.6 + 0.4 * Math.sin(t * 190)), 31), 0.01, 0.5], [note('marimba', 76, 0.8), 0, 0.7], [note('glock', 88, 0.8), 0.02, 0.5]], 0.35) },
  /** The gifts float in. */
  offer: { level: -4, voices: 1, priority: 6, minGapMs: 300, render: () => mix(1.2, [...[76, 79, 83].map((m, i) => [note('kalimba', m, 1), i * 0.09, 0.8]), [note('glock', 88, 1), 0.27, 0.4]], 0.4) },
  /** A gift is taken. */
  gift: {
    level: 0, voices: 1, priority: 8, minGapMs: 200, duck: { db: -5, holdS: 0.3, releaseS: 0.4 },
    render: () => mix(1.5, [...[72, 76, 79, 84, 88].flatMap((m, i) => [[note('uke', m - 12, 1), 0.06 * i, 0.6], [note('glock', m, 1.1), 0.06 * i, 0.5]]), [air(0.9, 9000, 0.6, decay(0.3, 0.05), 11), 0.2, 0.12]], 0.5),
  },
  /** On to the next island: wind and a rising run. */
  travel: { level: -4, voices: 1, priority: 5, minGapMs: 300, render: () => mix(1.1, [[rush(1, 400, 3000, 0.9, 41)], ...[67, 69, 72, 74, 76, 79].map((m, i) => [note('marimba', m, 0.4), 0.12 + i * 0.075, 0.4])], 0.25) },
  /** The King steps up: three proud notes. */
  king: { level: 1, voices: 1, priority: 9, minGapMs: 800, duck: { db: -8, holdS: 0.8, releaseS: 0.6 }, render: () => mix(2, [[0, [60, 67, 72]], [0.2, [60, 67, 72]], [0.4, [65, 72, 77, 81]]].flatMap(([at, c]) => [...c.map((m) => [note('ocarina', Math.min(m + 12, 88), at < 0.4 ? 0.17 : 1.1), at, 0.35]), ...c.map((m) => [note('marimba', m, 1), at, 0.6]), [hit('kick', 0, -2, 0.6), at, 0.8], [hit('snare', 0, 0, 0.3), at, 0.3]]), 0.6) },
  /** The King comes down. */
  slam: { level: 3, voices: 1, priority: 10, minGapMs: 400, duck: { db: -10, holdS: 0.35, releaseS: 0.6 }, render: () => mix(1.9, [[hit('kick', 0, -5, 1), 0, 1.2], [hit('cajonlow', 0, -5, 0.8), 0.005, 1], [tone(1.1, (t) => 38 + 90 * Math.exp(-t / 0.08), decay(0.3)), 0, 1], [hit('crash', 0, -2, 1.8), 0, 0.45], [hit('clap', 0, -3, 0.4), 0, 0.9], [rush(0.5, 3000, 300, 0.6, 51), 0.02], [hit('cajonhigh', 0, -5, 0.6), 0, 1], [hit('log', 0, -5, 0.8), 0.004, 0.9], [hit('snare', 0, -5, 0.5), 0.01, 0.5], ...chord('marimba', [60, 67, 72], 1, 0.6, 0.004)], 0.7) },
  /** Everybody bursts at the very end. */
  finale: {
    level: 2, voices: 1, priority: 10, minGapMs: 1000, duck: { db: -9, holdS: 1.6, releaseS: 1 },
    render: () => {
      const run = [72, 74, 76, 79, 81, 84, 86, 88, 91].map((m, i) => [note('marimba', m, 0.6), i * 0.05, 0.7]);
      const hits = [[0.46, [60, 67, 72, 76]], [0.82, [65, 69, 72, 77]], [1.06, [67, 71, 74, 79]], [1.42, [60, 67, 72, 76, 84]]];
      return mix(3.4, [...run, ...hits.flatMap(([at, c]) => [...c.map((m) => [note('uke', m, 1.8), at, 0.5]), ...c.map((m) => [note('marimba', m + 12, 1.4), at, 0.45]), [note('glock', c.at(-1) + 12, 1.6), at, 0.4], [hit('kick', 0, 0, 0.7), at, 0.9], [hit('clap', 1, 0, 0.4), at, 0.45]]), [hit('crash', 0, 0, 1.8), 1.42, 0.4]], 1);
    },
  },
  /** The result card. */
  result: { level: -1, voices: 1, priority: 8, minGapMs: 500, duck: { db: -5, holdS: 0.5, releaseS: 0.6 }, render: () => mix(1.7, [...[[79, 0], [84, 0.14], [88, 0.28]].flatMap(([m, at]) => [[note('marimba', m, 1.2), at, 0.9], [note('glock', m, 1.3), at, 0.4]]), ...chord('uke', [60, 64, 67, 72], 1.4, 0.45).map(([x, at, g]) => [x, at + 0.28, g]), [hit('clap', 0, 0, 0.3), 0.28, 0.4]], 0.6) },
  /** Short of the goal: three soft steps down. Short, and not cruel. */
  fail: { level: -3, voices: 1, priority: 10, minGapMs: 800, duck: { db: -9, holdS: 0.7, releaseS: 0.8 }, render: () => mix(1.4, [...[[74, 0], [72, 0.2], [67, 0.42]].flatMap(([m, at]) => [[note('marimba', m, 0.9), at, 0.8], [note('uke', m - 12, 0.9), at, 0.4]]), [hit('log', 1, -3, 0.6), 0.64, 0.5]], 0.4) },
};
