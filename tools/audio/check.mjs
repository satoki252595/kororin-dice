// Holds the audio files in the repository against what they promise; exit 1 on any miss.
//   npm run audio:check
// Music: the loudness of index.mjs (lufsOf) +/- 1 in the loop window, true peak below -1 dBTP, a seam
// nobody can hear, both layers exactly equally long, and fever at least 1 LU above calm on a model of
// a phone speaker (mono, 24 dB per octave high-pass at 250 Hz). Effects: loudness as set in sfx.mjs, true peak below -1 dBTP.
import fs from 'node:fs';
import path from 'node:path';
import { biquad } from './engine.mjs';
import { chainScale, effects, lufsOf, tracks } from './index.mjs';
import { decode, hashOf, loudness, momentary, ROOT, SR } from './lib.mjs';

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/audio/manifest.json'), 'utf8'));
const DIR = path.join(ROOT, 'public/audio');
let bad = 0;
const row = (name, text, misses) => {
  console.log(`${misses.length ? 'FAIL' : 'ok  '} ${name.padEnd(22)} ${text}${misses.length ? `  <- ${misses.join('; ')}` : ''}`);
  bad += misses.length;
};
const hashMiss = (e) => (fs.existsSync(path.join(DIR, e.file)) && hashOf(path.join(DIR, e.file)) === e.v ? [] : ['the file is not the one in the manifest: run npm run audio']);

/** What is left of it on a phone speaker, LUFS. */
const onPhone = ([l, r]) => {
  const a = biquad('highpass', 250, 0.5412), b = biquad('highpass', 250, 1.3066);
  return loudness([l.map((x, i) => b(a((x + r[i]) / 2)))]).I;
};

for (const id of Object.keys(tracks)) {
  const t = manifest.tracks[id], phone = [];
  if (!t) {
    row(id, '', ['not rendered']);
    continue;
  }
  const a = Math.round(t.loopStart * SR);
  const n = Math.round(t.loopEnd * SR) - a;
  const exact = (t.bars * t.beatsPerBar * 60 * SR) / t.bpm;
  for (const [k, f] of t.layers.entries()) {
    const miss = hashMiss(f);
    const pcm = decode(path.join(DIR, f.file));
    const loop = pcm.map((x) => x.subarray(a, a + n));
    const l = loudness(loop);
    if (Math.abs(l.I - lufsOf(id, k)) > 1) miss.push(`loudness, wanted ${lufsOf(id, k)}`);
    phone.push(onPhone(loop));
    if (k === 1 && phone[1] - phone[0] < 1) miss.push('no lift over calm on a phone speaker');
    if (l.TP >= -1) miss.push('true peak');
    if (Math.abs(n - exact) > 0.5) miss.push(`loop is ${n} samples, ${t.bars} bars are ${exact}`);
    // What follows the loop end in the file is the loop start again. If the two agree sample for
    // sample, jumping back at the loop end is the same as playing on.
    let ab = 0;
    let aa = 0;
    let bb = 0;
    const W = SR >> 1;
    for (let i = 0; i < W; i++) {
      const p = loop[0][i];
      const q = pcm[0][a + n + i];
      ab += p * q;
      aa += p * p;
      bb += q * q;
    }
    const same = ab / Math.sqrt(aa * bb);
    // and the step across the seam is no larger than steps around it
    let around = 0;
    for (let i = 1; i < 2000; i++) around = Math.max(around, Math.abs(loop[0][n - i] - loop[0][n - i - 1]), Math.abs(loop[0][i] - loop[0][i - 1]));
    const step = Math.abs(loop[0][0] - loop[0][n - 1]);
    if (same < 0.98) miss.push('the file does not continue with the loop start');
    if (step > around * 1.05) miss.push('click at the seam');
    row(f.file, `${l.I.toFixed(1)} LUFS (phone ${phone[k].toFixed(1)})  true peak ${l.TP.toFixed(1)} dBTP  LRA ${l.LRA.toFixed(1)}  ${(n / SR).toFixed(3)} s  seam likeness ${same.toFixed(4)}, step ${step.toFixed(4)} (around it ${around.toFixed(4)})`, miss);
  }
}
for (const [name, e] of Object.entries(effects)) {
  const m = manifest.sfx[name];
  if (!m) {
    row(name, '', ['not rendered']);
    continue;
  }
  const miss = hashMiss(m);
  const pcm = decode(path.join(DIR, m.file), { channels: 1 });
  const loud = momentary(pcm);
  const tp = loudness(pcm).TP;
  if (Math.abs(loud - (-16 + e.level)) > 1) miss.push(`wanted ${-16 + e.level} LUFS`);
  if (tp >= -1) miss.push('true peak');
  for (const k of ['voices', 'priority', 'minGapMs']) if (m[k] !== e[k]) miss.push(`${k} differs from sfx.mjs`);
  row(m.file, `${loud.toFixed(1)} LUFS (highest 400 ms)  true peak ${tp.toFixed(1)} dBTP`, miss);
}
for (const f of fs.readdirSync(DIR)) if (![...Object.values(manifest.sfx), ...Object.values(manifest.tracks).flatMap((t) => t.layers)].some((e) => e.file === f)) row(f, '', ['not in the manifest']);
if (JSON.stringify(manifest.chainScale) !== JSON.stringify(chainScale)) row('chainScale', '', ['differs from index.mjs']);
console.log(bad ? `${bad} problem(s)` : 'audio files are as promised');
process.exitCode = bad ? 1 : 0;
