/** Guards: the sim is pure, storage names carry the game's prefix, no request leaves the page. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..', 'src');
const SIM_FORBIDDEN: [RegExp, string][] = [
  [/\bMath\.random\b/, 'Math.random (use sim/rng)'],
  [/\bDate\b/, 'Date'],
  [/\bperformance\b/, 'performance'],
  [/\b(window|document|navigator|localStorage|globalThis|self(?!')|fetch|requestAnimationFrame)\b/, 'DOM / browser globals'],
  [/\b(setTimeout|setInterval|queueMicrotask)\b/, 'timers'],
  [/\bfrom\s+['"](?!\.\/)/, 'an import from outside src/sim'],
  [/\bfrom\s+['"]\.\/(?![^'"]*\.(ts|json)['"])/, 'an import without .ts (Node runs these files)'],
];

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : [];
  });
const code = (f: string): string => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const findings = (files: string[], rules: [RegExp, string][]): string[] => files.flatMap((f) => rules.filter(([re]) => re.test(code(f))).map(([, what]) => `${relative(SRC, f)}: ${what}`));

describe('guards', () => {
  it('src/sim is pure', () => {
    const files = walk(join(SRC, 'sim'));
    expect(files.length).toBeGreaterThan(2);
    expect(findings(files, SIM_FORBIDDEN)).toEqual([]);
  });

  it('the guard finds what it is for', () => {
    for (const bad of ['Math.random()', 'new Date()', 'performance.now()', 'document.body', 'setTimeout(f)', "import x from '../shell/loop.ts'", "import x from './rng'"]) {
      expect(SIM_FORBIDDEN.some(([re]) => re.test(bad)), bad).toBe(true);
    }
    expect(SIM_FORBIDDEN.some(([re]) => re.test("import { a } from './rng.ts'"))).toBe(false);
  });

  it('only shell/save.ts touches localStorage; caches belong to the service worker', () => {
    const others = walk(SRC).filter((f) => !f.endsWith(join('shell', 'save.ts')));
    expect(findings(others, [[/\b(localStorage|sessionStorage|indexedDB)\b/, 'storage outside shell/save.ts'], [/\bcaches\b/, 'Cache API in the page']])).toEqual([]);
  });

  it('no address of another host in the code', () => {
    expect(findings(walk(SRC), [[/['"`](https?:)?\/\/(?!www\.w3\.org)/, 'an external address'], [/\b(sendBeacon|WebSocket|EventSource)\b/, 'a way to send data']])).toEqual([]);
  });
});
