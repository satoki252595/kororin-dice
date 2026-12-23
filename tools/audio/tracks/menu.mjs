// "Asa no Shima" (morning on the island) - the title of kororin-dice: 100 bpm, 16 bars (38.4 s),
// C major. The hook of the game track at walking pace: ocarina, kalimba, a lazy ukulele. Written
// for this project. One layer.
import { compress, eq, line, room, rootAbove, Song, voicing, widen } from '../engine.mjs';

export const info = { bpm: 100, bars: 16, beatsPerBar: 4 };
const CH = { C: [0, 4, 7], 'C/E': [4, 7, 0], G: [7, 11, 2], G7: [7, 11, 2, 5], Am: [9, 0, 4], F: [5, 9, 0], Fm: [5, 8, 0], Em: [4, 7, 11], Dm: [2, 5, 9] };
const CHORDS = ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm|G', 'C', 'F', 'G', 'Em', 'Am', 'F', 'Fm', 'C/E', 'G7'];
const MELODY = `
 g5:2 c6:2 e6:8 d6:2 c6:2 | a5:2 c6:2 e6:8 r:4 | a5:2 c6:2 f6:4 e6:4 d6:2 c6:2 | d6:8 g5:4 r:4 |
 g5:2 c6:2 e6:8 f6:2 e6:2 | a5:2 c6:2 e6:4 g6:4 e6:4 | f6:4 d6:4 b5:4 d6:4 | c6:8 r:8 |
 a5:4 c6:4 f6:6 e6:2 | d6:8 b5:4 g5:4 | g5:4 b5:4 e6:6 d6:2 | c6:8 a5:4 r:4 |
 a5:4 c6:4 f6:4 a6:4 | ab6:6 g6:2 f6:4 c6:4 | e6:6 d6:2 c6:4 g5:4 | b5:6 a5:2 g5:4 r:4`;

const chordAt = (step) => {
  const c = CHORDS[Math.floor(step / 16)].split('|');
  return CH[c[Math.floor(((step % 16) / 16) * c.length)]];
};

export function render() {
  const s = new Song({ ...info, swing: 0.18, seed: 100 });
  const melody = line(MELODY.trim());
  s.blow('ocarina', 'ocarina', melody.map((n) => (n.midi > 86 ? { ...n, midi: n.midi - 12 } : n)), { pan: 0.05, breath: 0.03, vibrato: 0.2 });
  for (const n of melody) s.pluck('marimba', 'marimba', n.midi - 12, n.pos, { len: n.len + 2, vel: n.pos % 8 ? 0.7 : 0.9, pan: -0.25 });
  const FIG = [0, 2, 3, 1, 4, 3, 2, 3];
  for (let st = 0; st < s.steps; st += 2) s.pluck('kalimba', 'kalimba', voicing(chordAt(st), 60, 5)[FIG[(st / 2) % 8]], st, { len: 6, vel: st % 8 ? 0.6 : 0.85, pan: 0.4 });
  for (let bar = 0; bar < s.bars; bar++) {
    const b = bar * 16;
    for (const [k, up, v] of [[0, 0, 0.8], [6, 1, 0.5], [8, 0, 0.7], [14, 1, 0.5]]) {
      const c = voicing(chordAt(b + k), 57, 4);
      (up ? [3, 2, 1] : [0, 1, 2, 3]).forEach((i, q) => s.pluck('uke', 'uke', c[i], b + k + q * 0.12, { len: 5, vel: v, pan: -0.35, ms: 3 }));
    }
    s.bass('bass', rootAbove(chordAt(b), 36), b, 6, { vel: 0.8 });
    s.bass('bass', rootAbove(chordAt(b + 8), 36), b + 8, 5, { vel: 0.7 });
    if (bar % 4 === 3) for (const [k, m] of [[8, 84], [10, 88], [12, 91]]) s.pluck('glock', 'glock', m, b + k, { len: 8, vel: 0.6, pan: 0.5 });
  }
  const part = (f) => Array.from({ length: 16 }, (_, bar) => f(bar));
  s.drums('soft', 'shaker', part(() => '5...3...5...3...'), { pan: 0.3 });
  s.drums('soft', 'wood', part((b) => (b % 2 ? '......5.....4...' : '......5.........')), { pan: -0.4 });
  s.drums('low', 'cajonlow', part((b) => (b < 8 ? '6.......5.......' : '6.....4.5.......')), {});
  for (let st = 0; st < s.steps; st += 8) s.pad('pad', voicing(chordAt(st), 55, 4), st, 8, { cutoff: 1300, attack: 0.2, release: 0.4 });
  eq(s.bus('ocarina'), [['highpass', 380], ['peak', 2300, 0.8, 1.5]]);
  eq(s.bus('uke'), [['highpass', 200], ['highshelf', 4500, 0.7, 4]]);
  eq(s.bus('kalimba'), [['highpass', 180], ['highshelf', 5000, 0.7, 4]]);
  eq(s.bus('marimba'), [['highpass', 120], ['peak', 3000, 0.8, 2]]);
  for (const b of ['uke', 'pad']) widen(s.bus(b), 1.4);
  const out = s.mix({
    ocarina: { lu: 0, verb: 0.35 }, marimba: { lu: -7, verb: 0.25 }, kalimba: { lu: -6, verb: 0.3 }, uke: { lu: -6, verb: 0.2 }, glock: { lu: -13, verb: 0.5 },
    pad: { lu: -13, verb: 0.3, auto: [-8, 0, 1, 1] }, bass: { lu: -7, verb: 0.02 }, soft: { lu: -16, verb: 0.2, auto: [-40, 0, 0, 0] }, low: { lu: -12, verb: 0.15, auto: [-40, 0, 0, 0] },
  }, { room: room({ seconds: 1.1, bright: 7500, pre: 0.015, early: 0.8 }) });
  compress(eq(out, [['highpass', 34], ['highshelf', 7000, 0.7, 2]]), { level: -18, threshold: -12, ratio: 2, attack: 0.02, release: 0.2 });
  return { song: s, layers: [out] };
}
