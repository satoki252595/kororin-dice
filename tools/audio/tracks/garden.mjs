// "Korokoro Garden" - the game track of kororin-dice: 128 bpm, 48 bars (90 s), C major, light swing.
// Written for this project. The hook is the title word: three short notes and a long one (ko-ro-ri-n).
//   A 8  hook | A' 8 hook, brighter | B 8 long singing line | C 8 break: drums ask, marimba answers
//   D 8  the stomp | A'' 8 hook with everybody, turnaround
// calm = marimba, ukulele, kalimba, hand percussion; fever = the same tune by the whole band.
import { compress, eq, line, room, rootAbove, Song, voicing, widen } from '../engine.mjs';

export const info = { bpm: 128, bars: 48, beatsPerBar: 4 };

const CH = {
  C: [0, 4, 7], 'C/E': [4, 7, 0], C7: [0, 4, 7, 10], G: [7, 11, 2], G7: [7, 11, 2, 5], Am: [9, 0, 4], F: [5, 9, 0], Fm: [5, 8, 0],
  Em: [4, 7, 11], Dm: [2, 5, 9], A7: [9, 1, 4, 7],
};
const CHORDS = [
  'C', 'Am', 'F', 'G', 'C', 'Am', 'Dm|G', 'C',
  'C', 'Am', 'F', 'Fm', 'C/E', 'A7', 'Dm|G7', 'C',
  'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C7',
  'Am', 'Em', 'F', 'C', 'Dm', 'Em', 'F|G', 'G7',
  'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C|G',
  'C', 'Am', 'F', 'G', 'C', 'Am', 'Dm|G', 'C|G7',
];

const MELODY = `
 g5:2 c6:2 e6:4 r:2 d6:2 c6:4 | a5:2 c6:2 e6:4 r:2 d6:2 c6:4 | a5:2 c6:2 f6:3 e6:3 d6:2 c6:4 | d6:6 b5:2 g5:4 r:4 |
 g5:2 c6:2 e6:4 r:2 f6:2 e6:4 | a5:2 c6:2 e6:4 r:2 g6:2 e6:4 | f6:3 e6:3 d6:2 b5:3 d6:3 g5:2 | c6:6 r:2 g5:2 g5:2 g5:4 |
 g5:2 c6:2 e6:4 r:2 d6:2 c6:4 | a5:2 c6:2 e6:2 g6:4 e6:2 c6:4 | a5:2 c6:2 f6:3 g6:3 a6:2 f6:4 | ab6:4 g6:2 f6:2 c6:8 |
 g6:3 e6:3 c6:2 g6:3 e6:3 c6:2 | c#6:3 e6:3 g6:2 a6:4 r:4 | f6:2 f6:2 a6:2 f6:2 d6:2 b5:2 g5:2 b5:2 | c6:4 e6:2 c6:2 c6:4 r:4 |
 a5:6 c6:2 f6:6 e6:2 | d6:6 b5:2 g5:8 | g5:6 b5:2 e6:6 d6:2 | c6:6 a5:2 e5:8 |
 a5:4 c6:4 f6:4 a6:4 | g6:6 f6:2 d6:4 b5:4 | e6:3 d6:3 c6:2 g5:8 | bb5:4 c6:4 e6:4 g6:4 |
 r:8 a5:1 r:1 a5:1 r:1 c6:2 e6:2 | r:8 g5:1 r:1 g5:1 r:1 b5:2 e6:2 | r:8 a5:1 r:1 a5:1 r:1 c6:2 f6:2 | r:8 e6:2 g6:2 e6:2 c6:2 |
 r:8 d6:1 r:1 d6:1 r:1 f6:2 a6:2 | r:8 e6:1 r:1 e6:1 r:1 g6:2 b6:2 | a6:2 g6:2 f6:2 e6:2 d6:2 c6:2 b5:2 a5:2 | g5:2 a5:2 b5:2 d6:2 g6:4 r:4 |
 f6:3 f6:3 e6:2 f6:4 a6:4 | g6:3 g6:3 f6:2 d6:4 b5:4 | e6:3 e6:3 d6:2 e6:4 g6:4 | c6:3 d6:3 e6:2 a5:4 r:4 |
 f6:3 f6:3 e6:2 f6:4 a6:4 | b6:3 a6:3 g6:2 d6:4 g6:4 | e6:3 g6:3 c7:2 g6:4 e6:4 | c6:4 r:4 g5:2 a5:2 b5:2 d6:2 |
 g5:2 c6:2 e6:2 g6:2 r:2 e6:2 c6:4 | a5:2 c6:2 e6:2 a6:2 r:2 e6:2 c6:4 | a5:2 c6:2 f6:3 e6:3 d6:2 c6:4 | d6:3 e6:3 d6:2 b5:4 g5:4 |
 g5:2 c6:2 e6:2 g6:2 r:2 f6:2 e6:4 | a6:3 g6:3 e6:2 c6:4 a5:4 | f6:3 e6:3 d6:2 b5:3 d6:3 g6:2 | c6:6 r:2 g5:2 a5:2 b5:2 d6:2`;

/** Little answers where the tune breathes. */
const ANSWERS = [
  [3, 'r:12 b6:1 d7:1 g6:2'], [7, 'r:6 e6:1 g6:1 c7:4 r:4'], [11, 'r:8 c7:2 ab6:2 f6:2 c6:2'], [13, 'r:12 e6:1 a6:1 c#7:2'], [15, 'r:12 g6:1 c7:1 e7:2'],
  [17, 'r:8 b6:2 g6:2 d6:2 g6:2'], [19, 'r:8 e6:2 a6:2 c7:2 a6:2'], [22, 'r:8 e6:2 g6:2 c7:2 g6:2'], [31, 'r:12 g6:1 b6:1 d7:2'], [35, 'r:12 c7:1 a6:1 e6:2'], [47, 'r:6 e6:1 g6:1 c7:4 r:4'],
];

function chordAt(step) {
  const c = CHORDS[Math.floor(step / 16)].split('|');
  return CH[c[Math.floor(((step % 16) / 16) * c.length)]];
}
const sectionOf = (bar) => Math.floor(bar / 8);

export function render() {
  const s = new Song({ ...info, swing: 0.14, seed: 128 });
  const melody = line(MELODY.trim());
  if (melody.reduce((e, n) => Math.max(e, n.pos + n.len), 0) > s.steps) throw new Error('melody too long');
  const strong = (n) => (n.pos % 8 === 0 ? 1 : n.pos % 4 === 0 ? 0.92 : 0.82);
  const sec = (n) => sectionOf(Math.floor(n.pos / 16));

  // ---- the tune
  for (const n of melody) {
    s.pluck('marimba', 'marimba', n.midi, n.pos, { len: n.len + 2, vel: strong(n), pan: -0.08 });
    if (n.len >= 6) for (let k = 2; k < n.len; k++) s.pluck('marimba', 'marimba', n.midi, n.pos + k, { len: 2, vel: 0.4 + 0.03 * k, pan: -0.08 });
    if (n.len >= 2 && sec(n) !== 2) s.pluck('glock', 'glock', n.midi + (n.midi > 86 ? 0 : 12), n.pos, { len: 6, vel: strong(n) * 0.85, pan: 0.3 });
  }
  const low = (n) => (n.midi > 86 ? { ...n, midi: n.midi - 12 } : n);
  s.blow('song', 'ocarina', melody.filter((n) => sec(n) === 2).map(low), { pan: 0.06, breath: 0.03, vibrato: 0.22 });
  s.blow('ocarina', 'ocarina', melody.filter((n) => sec(n) !== 3).map(low), { pan: 0.12, breath: 0.03, vibrato: 0.18 });
  for (const n of melody) {
    if (n.len < 2) continue;
    const pcs = chordAt(n.pos);
    let m = n.midi - 3;
    while (!pcs.includes(((m % 12) + 12) % 12)) m--;
    s.pluck('second', 'marimba', m, n.pos, { len: n.len + 1, vel: strong(n) * 0.85, pan: -0.4 });
  }
  for (const [bar, t] of ANSWERS) for (const n of line(t, bar)) s.pluck('answer', 'glock', n.midi, n.pos, { len: 6, vel: 0.8, pan: 0.42 });

  // ---- break (bars 25-32): the title motif fills the half bar the tune leaves empty
  const HOOK = { 24: 'a5:2 c6:2 e6:4', 25: 'g5:2 b5:2 e6:4', 26: 'a5:2 c6:2 f6:4', 27: 'g5:2 c6:2 e6:4', 28: 'a5:2 d6:2 f6:4', 29: 'g5:2 b5:2 e6:4' };
  for (const [bar, t] of Object.entries(HOOK)) for (const n of line(t, Number(bar))) s.pluck('call', 'marimba', n.midi, n.pos, { len: n.len + 2, vel: 0.95, pan: -0.1 });

  // ---- ukulele: off-beat chops in A, open strums in B, a rolling 3-3-2 in D
  const strum = (bus, st, up, vel, len) => {
    const v = voicing(chordAt(st), 60, 4);
    (up ? [3, 2, 1] : [0, 1, 2, 3]).forEach((i, k) => s.pluck(bus, 'uke', v[i], st + k * (up ? 0.07 : 0.1), { len, vel: vel * (1 - 0.06 * k), pan: 0.32, ms: 2, release: 0.06 }));
  };
  const CHOP = [[2, 0, 0.8, 1.2], [6, 0, 0.9, 1.2], [10, 0, 0.8, 1.2], [14, 1, 0.8, 1.2]];
  const OPEN = [[0, 0, 0.9, 5], [6, 1, 0.6, 1.5], [8, 0, 0.75, 3.5], [12, 0, 0.8, 2], [14, 1, 0.65, 1.5]];
  const ROLL = [[0, 0, 1, 2.4], [3, 0, 0.9, 2.4], [6, 1, 0.8, 1.6], [8, 0, 1, 2.4], [11, 0, 0.9, 2.4], [14, 1, 0.85, 1.6]];
  const FAST = [[0, 0, 0.9], [2, 0, 0.6], [3, 1, 0.6], [4, 0, 1], [6, 1, 0.7], [7, 0, 0.55], [8, 0, 0.8], [10, 1, 0.7], [11, 0, 0.55], [12, 0, 1], [14, 1, 0.75], [15, 1, 0.55]];
  for (let bar = 0; bar < s.bars; bar++) {
    const b = bar * 16, p = sectionOf(bar);
    for (const [k, up, v, l] of p === 2 ? OPEN : p === 4 ? ROLL : CHOP) strum('uke', b + k, up, v, l);
    for (const [k, up, v] of FAST) strum('uke2', b + k, up, v, 0.9);
  }

  // ---- kalimba 8ths, marimba 16ths low
  const FIG = [0, 3, 1, 4, 2, 4, 1, 3];
  for (let st = 0; st < s.steps; st += 2) s.pluck('kalimba', 'kalimba', voicing(chordAt(st), 55, 5)[FIG[(st / 2) % 8]], st, { len: 5, vel: st % 8 ? 0.62 : 0.85, pan: -0.45 });
  const OST = 'x.xxx.xx.xx.x.xx';
  for (let st = 0; st < s.steps; st++) if (OST[st % 16] === 'x') s.pluck('ostinato', 'marimba', voicing(chordAt(st), 52, 4)[[0, 2, 1, 3][st % 4]], st, { len: 1.5, vel: st % 4 ? 0.62 : 0.9, pan: 0.5, release: 0.05 });

  // ---- bass: bounces in A, sings in B, stomps in D, leaves the break to the drums
  const root = (st) => rootAbove(chordAt(st), 36);
  const fifth = (st) => (root(st) + 7 > 48 ? root(st) - 5 : root(st) + 7);
  for (let bar = 0; bar < s.bars; bar++) {
    const b = bar * 16, p = sectionOf(bar);
    const half = chordAt(b) === chordAt(b + 8) ? fifth(b) : root(b + 8);
    s.bass('basscalm', root(b), b, p === 2 ? 7 : 3, { vel: 0.9 });
    s.bass('upcalm', root(b) + 12, b, p === 2 ? 7 : 3, { vel: 0.9, drive: 3 });
    s.bass('upcalm', half + 12, b + 8, p === 2 ? 6 : 3, { vel: 0.8, drive: 3 });
    s.bass('basscalm', half, b + 8, p === 2 ? 6 : 3, { vel: 0.8 });
    if (p !== 2) s.bass('basscalm', root(b + 8), b + 14, 1.5, { vel: 0.55 });
    const run = p === 3 ? [[0, 0, 2, 1], [3, 0, 1, 0.8], [6, 0, 1.5, 0.9]] : p === 4
      ? [[0, 0, 2.6, 1], [3, 0, 2.6, 0.9], [6, 12, 1.6, 0.8], [8, 0, 2.6, 1], [11, 0, 2.6, 0.9], [14, 7, 1.6, 0.85]]
      : [[0, 0, 2.6, 1], [3, 12, 0.9, 0.7], [4, 0, 1.6, 0.8], [6, 12, 1.4, 0.75], [8, 0, 2.6, 1], [11, 12, 0.9, 0.7], [12, 0, 1.6, 0.8], [14, 7, 1.4, 0.8]];
    for (const [k, up, l, v] of run) {
      const note = up === 7 ? fifth(b + k) : root(b + k) + up;
      s.bass('bassfever', note, b + k, l, { vel: v, drive: 2 });
      s.bass('upfever', note + 12, b + k, l, { vel: v, drive: 3 });
    }
  }
  for (let st = 0; st < s.steps; st += 8) s.pad('pad', voicing(chordAt(st), 55, 4), st, 8, { cutoff: 1500, attack: 0.08, release: 0.2 });

  // ---- percussion; every eighth bar is a fill
  const part = (f) => Array.from({ length: 48 }, (_, bar) => f(sectionOf(bar), bar % 8, bar));
  const none = '................';
  s.drums('cajon', 'cajonlow', part((p, i) => (p === 3 ? (i > 5 ? '8..8..8.8.8.8888' : '9..8..9.........') : i === 7 ? '8.....6.8.6.....' : p === 4 ? '8..7..8.8..7....' : '8.....6.8.......')), { ms: 4 });
  s.drums('cajon', 'cajonhigh', part((p, i) => (p === 3 ? (i > 5 ? '..5..5..5.5.5678' : '..6.76..........') : i === 7 ? '....8.......7788' : i % 2 ? '....8.....4.8...' : '....8.......8..3')), { ms: 4, pan: 0.1 });
  s.drums('shaker', 'shaker', part((p) => (p === 2 ? '6...4...6...4...' : '6353635363536353')), { pan: -0.35, ms: 5 });
  s.drums('wood', 'wood', part((p, i) => (p === 3 ? '6.6..6..........' : p === 0 && i < 4 ? none : i % 4 === 3 ? '..6...6...6.6.7.' : '......6.......6.')), { pan: 0.5, tune: 2 });
  s.drums('log', 'log', part((p, i) => (p === 3 ? '7..7..8.........' : i % 4 === 3 ? '......7.7.7.8.8.' : '......6.......7.')), { pan: -0.5, tune: 4, spread: 0.2 });
  s.drums('kick', 'kick', part((p, i) => (p === 3 ? (i > 5 ? '9...9...9.9.9999' : '9..9..9.........') : p === 4 ? '9...9...9...9...' : i === 7 ? '9.....7.9...9.9.' : i % 2 ? '9.....7.9.7.....' : '9.....7.9.......')), { ms: 2 });
  s.drums('knock', 'cajonhigh', part((p, i) => (p === 3 ? (i > 5 ? '9...9...9.9.9999' : '9..9..9.........') : p === 4 ? '9...9...9...9...' : i % 2 ? '9.....7.9.7.....' : '9.....7.9.......')), { ms: 2, tune: -3 });
  s.drums('fizz', 'shaker', part((p) => (p === 3 ? '................' : '9575957595759575')), { pan: -0.2, ms: 2 });
  s.drums('snare', 'snare', part((p, i) => (p === 3 ? (i > 5 ? '....7.7.7.7.8899' : '....9...........') : i === 7 ? '....9.......8899' : i % 2 ? '....9..3.3..9...' : '....9.......9..3')), { ms: 3, pan: 0.08 });
  s.drums('clap', 'clap', part((p, i) => (p === 3 ? (i < 6 ? '........8..8..8.' : none) : p === 4 ? '....8..8....8...' : p === 0 ? '............7...' : '....8.......8...')), { spread: 0.7, ms: 9 });
  s.drums('hat', 'hat', part((p) => (p === 3 ? none : p === 4 ? '..7...7...7...7.' : '7.5.6.5.7.5.6.5.')), { pan: 0.3, ms: 3 });
  s.drums('hat', 'openhat', part((p, i) => (p === 4 ? '..6...6...6...6.' : i % 2 ? '..............6.' : none)), { pan: 0.3 });
  s.drums('tamb', 'tamb', part((p) => (p === 1 || p >= 4 ? '....7.......7...' : none)), { pan: -0.4 });
  s.drums('crash', 'crash', part((_p, i) => (i === 0 ? '7...............' : none)), { pan: -0.2 });

  // ---- shaping
  eq(s.bus('marimba'), [['highpass', 180], ['peak', 3500, 0.8, 3], ['highshelf', 8000, 0.7, 3]]);
  eq(s.bus('second'), [['highpass', 200], ['peak', 3500, 0.8, 2]]);
  eq(s.bus('ostinato'), [['highpass', 110], ['peak', 300, 0.8, -2], ['peak', 2500, 0.8, 3]]);
  eq(s.bus('uke'), [['highpass', 200], ['peak', 420, 0.8, -2], ['highshelf', 4500, 0.7, 5]]);
  eq(s.bus('uke2'), [['highpass', 230], ['peak', 420, 0.8, -3], ['highshelf', 4500, 0.7, 6]]);
  eq(s.bus('ocarina'), [['highpass', 400], ['peak', 2500, 0.8, 2]]);
  eq(s.bus('song'), [['highpass', 380], ['peak', 2200, 0.8, 1.5]]);
  eq(s.bus('kalimba'), [['highpass', 160], ['highshelf', 5000, 0.7, 4]]);
  eq(s.bus('upcalm'), [['highpass', 160], ['peak', 600, 0.8, 3]]);
  eq(s.bus('upfever'), [['highpass', 160], ['peak', 700, 0.8, 4]]);
  eq(s.bus('knock'), [['highpass', 220]]);
  eq(s.bus('fizz'), [['highpass', 2500]]);
  eq(s.bus('call'), [['highpass', 180], ['peak', 3500, 0.8, 3]]);
  eq(s.bus('kick'), [['highpass', 38], ['peak', 75, 0.9, 3], ['peak', 300, 0.9, -4], ['peak', 3500, 0.7, 3]]);
  eq(s.bus('cajon'), [['highpass', 60], ['peak', 350, 0.8, -2], ['highshelf', 5000, 0.7, 3]]);
  eq(s.bus('snare'), [['highpass', 140], ['highshelf', 6000, 0.7, 3]]);
  eq(s.bus('hat'), [['highpass', 1500]]);
  eq(s.bus('pad'), [['highpass', 220]]);
  compress(s.bus('marimba'), { threshold: -14, ratio: 2, attack: 0.015, release: 0.12 });
  compress(s.bus('kick'), { threshold: -12, ratio: 3, attack: 0.012, release: 0.12 });
  for (const b of ['uke', 'uke2', 'pad', 'second']) widen(s.bus(b), 1.5);

  // ---- two mixes of one performance; `auto` has one value for each section A A' B C D A''
  const hill = room({ seconds: 0.8, bright: 8500, pre: 0.01, early: 0.8 });
  const calm = s.mix({
    marimba: { lu: 0, verb: 0.2, auto: [0, 0, -9, 0, 0, 0] },
    song: { lu: -2, verb: 0.3 },
    second: { lu: -9, verb: 0.2, auto: [-40, 0, -40, -4, 0, 0] },
    answer: { lu: -11, verb: 0.35 },
    uke: { lu: -5, verb: 0.16, auto: [0, 0, 0, -40, 1, 0] },
    kalimba: { lu: -8, verb: 0.25, auto: [-6, 0, 1, -40, 0, 1] },
    pad: { lu: -14, verb: 0.2, auto: [-40, -5, 2, -8, 0, 1] },
    basscalm: { lu: -7, verb: 0.02, auto: [0, 0, 0, -3, 1, 0] },
    upcalm: { lu: -13, verb: 0.02, auto: [0, 0, 0, -3, 1, 0] },
    call: { lu: -2, verb: 0.25, auto: [-40, -40, -40, 0, -40, -40] },
    cajon: { lu: -8, verb: 0.15, auto: [-1, 0, -5, 3, 1, 1] },
    shaker: { lu: -15, verb: 0.12, auto: [-2, 0, -2, -40, 1, 1] },
    wood: { lu: -14, verb: 0.3, auto: [0, 0, -4, 3, 0, 0] },
    log: { lu: -15, verb: 0.25, auto: [-40, -4, -40, 4, 0, 0] },
  }, { room: hill });
  const fever = s.mix({
    marimba: { lu: -1, verb: 0.14, auto: [0, 0, -5, 1, 0, 0] },
    ocarina: { lu: -4, verb: 0.25, auto: [-3, 0, 2, 0, 1, 1] },
    glock: { lu: -11, verb: 0.3, auto: [0, 0, 0, 1, 1, 1] },
    second: { lu: -8, verb: 0.18, auto: [-4, 0, 0, 1, 0, 0] },
    answer: { lu: -10, verb: 0.35 },
    uke2: { lu: -6, verb: 0.1, auto: [0, 0, 0, -8, -3, 0] },
    uke: { lu: -8, verb: 0.12, auto: [-40, -40, -2, -40, 2, -3] },
    ostinato: { lu: -10, verb: 0.12, auto: [0, 0, 1, -40, 1, 1] },
    pad: { lu: -13, verb: 0.18, auto: [-4, 0, 1, -4, 1, 1] },
    bassfever: { lu: -5, verb: 0.02 },
    upfever: { lu: -9, verb: 0.02 },
    call: { lu: -2, verb: 0.2, auto: [-40, -40, -40, 0, -40, -40] },
    knock: { lu: -9, verb: 0.06 },
    fizz: { lu: -13, verb: 0.05 },
    kick: { lu: -4, verb: 0.05 },
    snare: { lu: -7, verb: 0.16, auto: [0, 0, -3, 1, 0, 0] },
    clap: { lu: -10, verb: 0.22, auto: [0, 0, -2, 4, 2, 0] },
    hat: { lu: -13, verb: 0.08 },
    tamb: { lu: -14, verb: 0.15 },
    log: { lu: -12, verb: 0.2, auto: [0, 0, -4, 4, 0, 0] },
    crash: { lu: -14, verb: 0.2 },
  }, { room: hill });
  const glue = { level: -18, threshold: -12, ratio: 2, attack: 0.02, release: 0.2 };
  compress(eq(calm, [['highpass', 34], ['highshelf', 7000, 0.7, 3]]), glue);
  compress(eq(fever, [['highpass', 34], ['highshelf', 7000, 0.7, 2]]), glue);
  return { song: s, layers: [calm, fever] };
}
