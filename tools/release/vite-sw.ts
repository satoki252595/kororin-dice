/**
 * Vite plugin: stamps the build. The build id is a hash of every shipped file; it goes into
 * sw.js and into <meta name="game-build"> of index.html. It also writes the page texts that come
 * from game.config.json (title, description, manifest).
 *
 * GAME_BUILD_TAG=x makes a build that differs only in its id (the release rehearsal uses it).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';
import game from '../../game.config.json' with { type: 'json' };

const TOKEN = '__GAME_BUILD__';
/** Shipped, but not needed offline. */
const NOT_PRECACHED = [/^sw\.js$/, /^audio\//, /^social-card\./, /\.map$/];

interface ManifestFile {
  file: string;
  v: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export function audioUrls(): string[] {
  const m = JSON.parse(readFileSync('src/audio/manifest.json', 'utf8')) as {
    tracks: Record<string, { layers: ManifestFile[] }>;
    sfx: Record<string, ManifestFile>;
  };
  const files = [...Object.values(m.sfx), ...Object.values(m.tracks).flatMap((t) => t.layers)];
  return files.map((f) => `./audio/${f.file}?v=${f.v}`);
}

export function gameBuild(): Plugin {
  let outDir = 'dist';
  return {
    name: 'game-build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    transformIndexHtml(html) {
      return html
        .replaceAll('%TITLE%', escapeHtml(game.title))
        .replaceAll('%SHORT_NAME%', escapeHtml(game.shortName))
        .replaceAll('%DESCRIPTION%', escapeHtml(game.description))
        .replaceAll('%URL%', game.site + game.publicBase)
        .replaceAll('%THEME%', game.themeColor)
        .replaceAll('%BACKDROP%', game.backdrop)
        .replaceAll('%BUILD%', TOKEN + (process.env.GAME_BUILD_TAG ?? ''));
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: JSON.stringify(
          {
            id: game.publicBase,
            name: game.title,
            short_name: game.shortName,
            description: game.description,
            lang: 'ja',
            start_url: './',
            scope: './',
            display: 'standalone',
            orientation: 'portrait',
            background_color: game.backdrop,
            theme_color: game.themeColor,
            icons: [
              { src: './icons/icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' },
              { src: './icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          null,
          1,
        ),
      });
    },
    closeBundle() {
      const swPath = join(outDir, 'sw.js');
      if (!existsSync(swPath)) return;
      const files = walk(outDir)
        .map((p) => relative(outDir, p).split(sep).join('/'))
        .sort();
      const h = createHash('sha256');
      for (const f of files) h.update(f).update(readFileSync(join(outDir, f)));
      const id = h.digest('hex').slice(0, 12);

      const indexPath = join(outDir, 'index.html');
      const html = readFileSync(indexPath, 'utf8');
      if (!html.includes(TOKEN)) throw new Error('index.html lost its build token');
      writeFileSync(indexPath, html.replaceAll(new RegExp(`${TOKEN}[\\w-]*`, 'g'), id));

      const audio = audioUrls();
      for (const u of audio) {
        const f = u.slice(2, u.indexOf('?'));
        if (!files.includes(f)) throw new Error(`the audio manifest names a missing file: ${f}`);
      }
      const precache = files.filter((f) => !NOT_PRECACHED.some((re) => re.test(f))).map((f) => './' + f);
      const sw = readFileSync(swPath, 'utf8')
        .replace("'__PREFIX__'", JSON.stringify(game.prefix))
        .replace("'__BUILD_ID__'", JSON.stringify(id))
        .replace('/*__PRECACHE__*/ []', JSON.stringify(precache))
        .replace('/*__AUDIO__*/ []', JSON.stringify(audio));
      if (/__[A-Z_]+__/.test(sw)) throw new Error('sw.js still has an unfilled token');
      writeFileSync(swPath, sw);
      console.log(`build ${id}: ${precache.length} files precached, ${audio.length} audio files filled in later`);
    },
  };
}
