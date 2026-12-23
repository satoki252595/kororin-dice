// Fetches the recordings named in samples.config.json from the Versilian Community Sample
// Library (VCSL, CC0 1.0) at a pinned commit, cuts and tunes them, and writes
// tools/audio/samples/<instrument>/*.flac (mono, 44.1 kHz, 16 bit) and samples.json with the
// source path of every file. Needs the network once; rendering does not.
//   node tools/audio/import-samples.mjs [instrument ...]
import fs from 'node:fs';
import path from 'node:path';
import { decode, detectBarPitch, detectPitch, encode, midiToHz, ROOT, SR, tmpDir } from './lib.mjs';

const REPO = 'sgossner/VCSL';
const COMMIT = 'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e';
const DIR = path.join(ROOT, 'tools/audio/samples');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/audio/samples.config.json'), 'utf8'));
const only = process.argv.slice(2);
const listFile = path.join(DIR, 'samples.json');
const list = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : {};
Object.assign(list, { source: `https://github.com/${REPO}`, commit: COMMIT, licence: 'CC0-1.0', instruments: list.instruments ?? {} });

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
};
const tree = (await (await get(`https://api.github.com/repos/${REPO}/git/trees/${COMMIT}?recursive=1`)).json()).tree;
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The note in the file name; libraries disagree about octaves, so only the pitch class is used. */
function pitchClass(name) {
  const m = [...name.matchAll(/(?:^|_)([A-Ga-g])(#?)(\d)(?=_|\.)/g)][0];
  return m ? (NAMES[m[1].toUpperCase()] + (m[2] ? 1 : 0)) % 12 : null;
}

for (const [inst, c] of Object.entries(cfg.instruments)) {
  if (only.length && !only.includes(inst)) continue;
  const files = tree.filter((e) => e.type === 'blob' && new RegExp(c.match).test(e.path)).map((e) => e.path);
  if (!files.length) throw new Error(`${inst}: nothing matches ${c.match}`);
  fs.rmSync(path.join(DIR, inst), { recursive: true, force: true });
  fs.mkdirSync(path.join(DIR, inst), { recursive: true });
  const out = [];
  for (const p of files) {
    const wav = path.join(tmpDir(), 'in.wav');
    const url = `https://raw.githubusercontent.com/${REPO}/${COMMIT}/${p.split('/').map(encodeURIComponent).join('/')}`;
    fs.writeFileSync(wav, Buffer.from(await (await get(url)).arrayBuffer()));
    const [x] = decode(wav, { channels: 1 });
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    // start 1 ms before the sound passes -34 dB of its peak
    let a = x.findIndex((v) => Math.abs(v) > peak * 0.02);
    a = Math.max(0, a - Math.round(0.001 * SR));
    const n = Math.min(x.length - a, Math.round(c.seconds * SR));
    const y = x.slice(a, a + n);
    const fade = Math.min(Math.round(0.25 * c.seconds * SR), Math.floor(n / 3));
    for (let i = 0; i < n; i++) {
      y[i] *= 0.89 / peak;
      if (i < 24) y[i] *= i / 24;
      if (i > n - fade) y[i] *= Math.pow((n - i) / fade, 1.5);
    }
    const base = path.basename(p, '.wav').replace(/#/g, 's').replace(/[^\w-]/g, '_');
    const entry = { file: `${inst}/${base}.flac`, from: p };
    if (c.pitched) {
      const pc = pitchClass(path.basename(p));
      if (pc === null) throw new Error(`no note in ${p}`);
      const hints = [];
      for (let m = c.low; m <= c.high; m++) if (((m % 12) + 12) % 12 === pc) hints.push(midiToHz(m));
      const d = c.pitched === 'bar' ? detectBarPitch(y, hints) : detectPitch(y, hints);
      entry.midi = +(69 + 12 * Math.log2(d.hz / 440)).toFixed(3);
      entry.sure = +d.r.toFixed(3);
      if (d.r < 0.9) {
        console.log(`  left out, pitch not certain (${entry.sure}): ${path.basename(p)}`);
        continue;
      }
    }
    encode([y], path.join(DIR, entry.file));
    out.push(entry);
  }
  out.sort((a, b) => (a.midi ?? 0) - (b.midi ?? 0) || (a.file < b.file ? -1 : 1));
  list.instruments[inst] = out;
  console.log(inst, out.map((o) => (o.midi ? `${o.midi}(${o.sure})` : path.basename(o.file, '.flac'))).join(' '));
}
for (const k of Object.keys(list.instruments)) if (!cfg.instruments[k]) delete list.instruments[k];
fs.writeFileSync(listFile, JSON.stringify(list, null, 1) + '\n');
