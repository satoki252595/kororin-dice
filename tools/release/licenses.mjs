// Every file of the release build with its origin and licence -> LICENSES.md.
//   npm run build && npm run licenses
// Exits 1 when a shipped file is not known here, when a recording has no source, or when an npm
// package that goes into the bundle is missing from the credits page.
import fs from 'node:fs';
import path from 'node:path';
import { GAME, ROOT } from '../browser.mjs';

const dist = path.join(ROOT, 'dist');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const pkg = read('package.json');
const samples = read('tools/audio/samples/samples.json');
const deps = Object.keys(pkg.dependencies ?? {}).map((name) => {
  const p = read(`node_modules/${name}/package.json`);
  return { name, version: p.version, licence: p.license, url: p.homepage ?? `https://www.npmjs.com/package/${name}` };
});
const OURS = `made for ${GAME.id} (this repository)`;
const bundled = deps.length ? `${OURS}; includes ${deps.map((d) => `${d.name} ${d.version} (${d.licence}, ${d.url})`).join(', ')}` : OURS;
const RULES = [
  [/^(index\.html|manifest\.webmanifest|sw\.js|credits\.html)$/, 'page, manifest, service worker, credits', OURS],
  [/^assets\/[\w-]+\.js$/, 'game code, bundled', bundled],
  [/^assets\/[\w-]+\.css$/, 'styles', OURS],
  [/^icons\/[\w-]+\.png$|^social-card\.png$/, 'icons and social card, drawn in tools/release/icon-art.mjs', OURS],
  [/^audio\/[\w-]+\.m4a$/, 'music and effects, rendered by tools/audio from scores and synthesis in this repository', `${OURS}, with recordings of the Versilian Community Sample Library (CC0 1.0, ${samples.source})`],
];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const problems = [];
const rows = walk(dist).map((p) => path.relative(dist, p)).sort().map((f) => {
  const r = RULES.find(([re]) => re.test(f));
  if (!r) problems.push(`no known licence: ${f}`);
  return `| \`${f.replace(/^(assets\/\w+)-[\w-]+\./, '$1-*.')}\` | ${r?.[1] ?? '?'} | ${r?.[2] ?? '?'} |`;
});
if (samples.licence !== 'CC0-1.0') problems.push('the recordings are not CC0');
for (const [inst, list] of Object.entries(samples.instruments)) for (const s of list) if (!s.from || !fs.existsSync(path.join(ROOT, 'tools/audio/samples', s.file))) problems.push(`recording without file or source: ${inst} ${s.file}`);
const credits = fs.readFileSync(path.join(ROOT, 'public/credits.html'), 'utf8');
for (const d of deps) if (!credits.includes(d.name)) problems.push(`${d.name} is not on the credits page`);
if (!credits.includes(samples.source)) problems.push('the sample library is not on the credits page');

const md = `# Licences of the shipped files

Written by \`npm run licenses\`, which fails when \`dist/\` holds a file that is not known here.
No fonts are shipped, and the game asks no other host for anything.

| File | What | Origin and licence |
|---|---|---|
${rows.join('\n')}

## Recordings

From [VCSL](${samples.source}), commit \`${samples.commit}\`, licence CC0 1.0 (public domain dedication).
The source path of every file is in \`tools/audio/samples/samples.json\`.

| Instrument | Files | Folder in VCSL |
|---|---|---|
${Object.entries(samples.instruments).map(([k, l]) => `| ${k} | ${l.length} | ${[...new Set(l.map((s) => path.dirname(s.from)))].join('<br>')} |`).join('\n')}
`;
fs.writeFileSync(path.join(ROOT, 'LICENSES.md'), md);
console.log(`${rows.length} shipped files, ${Object.values(samples.instruments).flat().length} recordings, ${deps.length} bundled package(s) -> LICENSES.md`);
for (const p of problems) console.log(`FAIL ${p}`);
process.exitCode = problems.length ? 1 : 0;
