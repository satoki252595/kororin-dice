// Measures what comes out of the game, not only what is in the files: plays the real mixer, the
// real music player and the real effect player (src/shell) offline in a browser, with a crowd of
// effects on top, and holds loudness and peaks against limits. Exit 1 on a miss.
//   npm run audio:proof [-- --engine=chromium|webkit --wav]     (--wav: also .scratch/proof-*.wav)
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { launch, option } from '../browser.mjs';
import { encode, loudness, ROOT, SR } from './lib.mjs';

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/audio/manifest.json'), 'utf8'));
const vite = await createServer({ root: ROOT, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error', appType: 'mpa' });
await vite.listen();
const url = `http://127.0.0.1:${vite.httpServer.address().port}/`;
const PART = 8; // seconds: calm | calm + effects | fever | fever + effects | back to calm
const engines = option('engine') ? [option('engine')] : ['chromium', 'webkit'];
let bad = 0;

async function render(page, track) {
  const b64 = await page.evaluate(
    async ({ manifest, track, PART, SR }) => {
      const load = (p) => import(/* @vite-ignore */ p);
      const { buildMixer } = await load('/src/shell/audio.ts');
      const { MusicPlayer } = await load('/src/shell/music.ts');
      const { SfxPlayer } = await load('/src/shell/sfx.ts');
      const ctx = new OfflineAudioContext(2, PART * 5 * SR, SR);
      const files = new Map();
      const get = async (key, f) => files.set(key, await ctx.decodeAudioData(await (await fetch(`/audio/${f}`)).arrayBuffer()));
      await Promise.all([
        ...manifest.tracks[track].layers.map((l, i) => get(`${track}:${i}`, l.file)),
        ...Object.entries(manifest.sfx).map(([k, e]) => get(`sfx:${k}`, e.file)),
      ]);
      const mix = buildMixer(ctx);
      const music = new MusicPlayer(manifest, (k) => files.get(k));
      const sfx = new SfxPlayer(manifest, (k) => files.get(k), (d) => music.duck(d));
      sfx.graceUntil = Infinity;
      const at = (t, fn) => void ctx.suspend(t).then(() => {
        fn();
        void ctx.resume();
      });
      music.attach(ctx, mix.music);
      sfx.attach(ctx, mix.sfx);
      music.play(track);
      const names = Object.keys(manifest.sfx);
      const small = names.filter((n) => manifest.sfx[n].voices > 2);
      const big = names.filter((n) => manifest.sfx[n].voices === 2);
      const rare = names.filter((n) => manifest.sfx[n].voices === 1);
      for (const part of [1, 3]) {
        // 12 small effects a second, chains rising, a big one every second, a fanfare every two
        for (let i = 0; i < PART * 12 - 12; i++) {
          at(part * PART + i / 12, () => {
            sfx.play(small[i % small.length], { step: i % 13, pan: ((i % 5) - 2) / 3 });
            if (i % 12 === 6) sfx.play(big[((i - 6) / 12) % big.length]);
            if (i % 24 === 0) sfx.play(rare[(i / 24) % rare.length]);
          });
        }
      }
      at(2 * PART - 0.4, () => music.setIntensity(1));
      at(4 * PART - 0.4, () => music.setIntensity(0));
      const out = await ctx.startRendering();
      const all = new Float32Array(out.length * 2);
      all.set(out.getChannelData(0));
      all.set(out.getChannelData(1), out.length);
      const bytes = new Uint8Array(all.buffer);
      let s = '';
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    },
    { manifest, track, PART, SR },
  );
  const b = Buffer.from(b64, 'base64');
  const all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  return [all.subarray(0, all.length / 2), all.subarray(all.length / 2)];
}

try {
  for (const engine of engines) {
    const browser = await launch(engine);
    const page = await browser.newPage();
    await page.goto(`${url}credits.html`);
    for (const track of Object.keys(manifest.tracks)) {
      const pcm = await render(page, track);
      if (process.argv.includes('--wav')) encode(pcm, path.join(ROOT, `.scratch/proof-${engine}-${track}.wav`));
      const parts = ['calm', 'calm + effects', 'fever', 'fever + effects', 'crossfade back'].map((name, i) => {
        // skip the first second after a change
        const cut = pcm.map((x) => x.subarray((i * PART + 1) * SR, (i + 1) * PART * SR - SR / 2));
        return { name, ...loudness(cut) };
      });
      for (const p of parts) console.log(`${engine} ${track}: ${p.name.padEnd(16)} ${p.I.toFixed(1)} LUFS, loudest 400 ms ${p.M.toFixed(1)}, true peak ${p.TP.toFixed(1)} dBTP`);
      const [calm, calmFx, fever, feverFx] = parts;
      const must = (ok, what) => {
        if (!ok) {
          bad++;
          console.log(`FAIL ${engine} ${track}: ${what}`);
        }
      };
      must(parts.every((p) => p.TP < -1), 'true peak below -1 dBTP');
      const lift = manifest.tracks[track].layers.length > 1 ? [1, 3.2] : [-1.5, 1.5]; // fever is meant to be louder
      must(fever.I - calm.I > lift[0] && fever.I - calm.I < lift[1], `fever is ${lift.join(' to ')} LU above calm`);
      must(calm.I > -22 && calm.I < -17, 'music alone between -22 and -17 LUFS');
      must(calmFx.I - calm.I > 0.5 && feverFx.I - fever.I > 0.5, 'effects are heard over the music');
      must(calmFx.I - calm.I < 7 && feverFx.I - fever.I < 7, 'effects do not bury the music');
    }
    await browser.close();
  }
} finally {
  await vite.close();
}
console.log(bad ? `${bad} problem(s)` : 'the mix is within its limits');
process.exitCode = bad ? 1 : 0;
