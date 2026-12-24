// Renders the music and the effects from the sources in this folder, writes public/audio/*.m4a
// and src/audio/manifest.json.
//   node tools/audio/build.mjs              everything
//   node tools/audio/build.mjs music|sfx    one half
//   ... music --track=garden              one track; the others stay as they are
//   ... --stems                             also .scratch/audio/<track>-<bus>.wav, to judge a mix
//
// A music file holds [last second of the loop] + loop + [first second of the loop]. The player
// loops the window in the middle, so the seam does not depend on how a decoder treats the
// silence that AAC encoders put in front.
import fs from 'node:fs';
import path from 'node:path';
import { master } from './engine.mjs';
import { decode, encode, hashOf, loudness, momentary, dbToGain, ROOT, SR } from './lib.mjs';
import { chainScale, effects, lufsOf, tracks } from './index.mjs';

const OUT = path.join(ROOT, 'public/audio');
const MANIFEST = path.join(ROOT, 'src/audio/manifest.json');
const TARGET = -16;
const PAD = SR; // 1 s
const args = process.argv.slice(2);
const what = args.find((a) => !a.startsWith('--'));
const onlyTrack = args.find((a) => a.startsWith('--track='))?.slice(8);
const round = (x, d = 1) => Number(x.toFixed(d));
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(path.dirname(MANIFEST), { recursive: true });
const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : { tracks: {}, sfx: {} };
manifest.chainScale = chainScale;

/** Straight up to 0.5, then rounded; never above 0.74 (-2.6 dBFS). */
const softClip = (v) => {
  const a = Math.abs(v);
  return a <= 0.5 ? v : Math.sign(v) * (0.5 + 0.24 * Math.tanh((a - 0.5) / 0.24));
};

/** The loop window of a decoded music file. */
const windowOf = (ch, n) => ch.map((x) => x.subarray(PAD, PAD + n));

if (what !== 'sfx') {
  manifest.tracks = Object.fromEntries(Object.entries(onlyTrack ? manifest.tracks : {}).filter(([id]) => tracks[id]));
  for (const [id, track] of Object.entries(tracks)) {
    if (onlyTrack && id !== onlyTrack) continue;
    const { song, layers } = track.render();
    const n = song.length;
    if (args.includes('--stems')) {
      fs.mkdirSync(path.join(ROOT, '.scratch/audio'), { recursive: true });
      for (const [b, ch] of song.buses) encode(ch, path.join(ROOT, `.scratch/audio/${id}-${b}.wav`));
    }
    const done = layers.map((layer, i) => {
      const file = `${id}-${['calm', 'fever'][i]}.m4a`;
      let ceilingDb = -2;
      for (;;) {
        const m = master(layer, { lufs: lufsOf(id, i), ceilingDb });
        const ext = m.ch.map((x) => {
          const y = new Float32Array(n + 2 * PAD);
          y.set(x.subarray(n - PAD));
          y.set(x, PAD);
          y.set(x.subarray(0, PAD), PAD + n);
          return y;
        });
        encode(ext, path.join(OUT, file), { bitrate: '128k' });
        const back = decode(path.join(OUT, file));
        const l = loudness(windowOf(back, n));
        // the encoder can add a little to the peaks: leave more room and render again
        if (l.TP > -1.1 && ceilingDb > -5) {
          ceilingDb -= 0.5;
          continue;
        }
        console.log(`${file}: ${round(l.I)} LUFS, true peak ${round(l.TP)} dBTP, LRA ${round(l.LRA)}, limiter up to ${round(m.reductionDb)} dB, ${Math.round(fs.statSync(path.join(OUT, file)).size / 1024)} KB`);
        return { file, v: hashOf(path.join(OUT, file)), lufs: round(l.I), truePeak: round(l.TP), pcm: windowOf(back, n) };
      }
    });
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < n && done[1]; i++) {
      const a = done[0].pcm[0][i] + done[0].pcm[1][i];
      const b = done[1].pcm[0][i] + done[1].pcm[1][i];
      ab += a * b;
      aa += a * a;
      bb += b * b;
    }
    manifest.tracks[id] = {
      ...track.info,
      loopStart: PAD / SR,
      loopEnd: (PAD + n) / SR,
      layerCorrelation: done[1] ? round(Math.max(0, ab / Math.sqrt(aa * bb)), 3) : 1,
      layers: done.map(({ pcm: _pcm, ...f }) => f),
    };
  }
}

if (what !== 'music') {
  manifest.sfx = {};
  for (const [name, e] of Object.entries(effects)) {
    const x = e.render();
    const file = `${name}.m4a`;
    // `level` is the loudness aimed at, relative to the music. Drum hits are all peak: push them
    // into a soft clip (at most 9 dB) instead of leaving them too quiet to hear over the music.
    const want = TARGET + e.level;
    const m0 = momentary([x]);
    let peak = 0;
    for (const v of x) peak = Math.max(peak, Math.abs(v));
    const clean = -1.5 - 20 * Math.log10(peak);
    let db = want - m0;
    let y = x.map((v) => v * dbToGain(db));
    if (db > clean) {
      for (let k = 0; k < 5; k++) {
        db = Math.min(db, clean + 9);
        y = x.map((v) => softClip(v * dbToGain(db)));
        const miss = want - momentary([y]);
        if (Math.abs(miss) < 0.2 || db >= clean + 9) break;
        db += miss;
      }
    }
    encode([y], path.join(OUT, file), { bitrate: '96k' });
    const l = loudness(decode(path.join(OUT, file), { channels: 1 }));
    const got = momentary(decode(path.join(OUT, file), { channels: 1 }));
    manifest.sfx[name] = { file, v: hashOf(path.join(OUT, file)), lufs: round(got), voices: e.voices, priority: e.priority, minGapMs: e.minGapMs, ...(e.duck ? { duck: e.duck } : {}) };
    console.log(`${file}: ${round(got)} LUFS (wanted ${want}${db > clean ? `, soft clip ${round(db - clean)} dB` : ''}), true peak ${round(l.TP)}, ${round(x.length / SR, 2)} s`);
  }
}

for (const f of fs.readdirSync(OUT)) {
  const used = [...Object.values(manifest.sfx), ...Object.values(manifest.tracks).flatMap((t) => t.layers)].some((e) => e.file === f);
  if (!used) fs.rmSync(path.join(OUT, f));
}
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
