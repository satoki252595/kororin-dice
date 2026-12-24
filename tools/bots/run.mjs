// Bot runner: plays many games of src/sim/bots.ts in several processes and holds the results
// against tools/bots/gates.json. Exit code 1 when a gate fails.
//   npm run bots [-- --gates=file.json --jobs=4 --games=200 --only=text --json=out.json]
//
// gates.json: { "gates": [ { "name", "policy", "stage", "games", "seed"?, "metric", "agg"?,
//   "min"?, "max"?, "per"?, "known"? } ] }
//   agg     mean (default), min, max, or a percentile like "p10" / "p50"
//   policies + across   instead of "policy": several policies, compared with each other by
//           "best/mean", "spread" (highest - lowest) or "largest rise" (from one to the next)
//   per     another policy: the value is divided by what that policy reaches on the same seeds
//   known   { "min"?, "max"?, "why" }: a gate that is missed today and accepted for a reason.
//           Inside the known range it is reported as KNOWN and does not fail; outside it does.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const opt = (name, fallback) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : fallback;
};
const { gates } = JSON.parse(fs.readFileSync(opt('gates', path.join(here, 'gates.json')), 'utf8'));
const only = opt('only');
const forced = Number(opt('games', 0));
const jobs = Math.max(1, Math.min(6, Number(opt('jobs', Math.min(4, os.availableParallelism())))));
const chosen = gates.filter((g) => !only || g.name.includes(only));
if (!chosen.length) throw new Error('no gate to check');

// one batch per policy and stage; gates that look at the same games share them
const runs = new Map();
for (const g of chosen) {
  for (const policy of [...(g.policies ?? [g.policy]), ...(g.per ? [g.per] : [])]) {
    const key = JSON.stringify([policy, g.stage ?? 1, g.seed ?? 1]);
    const n = forced || (g.games ?? 100);
    runs.set(key, Math.max(runs.get(key) ?? 0, n));
  }
}
const CHUNK = 10;
const queue = [];
for (const [key, n] of runs) {
  const [policy, stage, seed] = JSON.parse(key);
  for (let i = 0; i < n; i += CHUNK) queue.push({ key, policy, stage, first: seed + i, count: Math.min(CHUNK, n - i) });
}

const results = new Map([...runs].map(([k, n]) => [k, new Array(n)]));
const t0 = performance.now();
let failed = null;
await Promise.all(
  Array.from({ length: Math.min(jobs, queue.length) }, () => new Promise((resolve) => {
    const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(here, 'worker.mjs')], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    let busy = null;
    const next = () => {
      busy = failed ? null : (queue.shift() ?? null);
      if (busy) p.send(busy);
      else p.disconnect();
    };
    p.on('message', (rows) => {
      const [, , seed] = JSON.parse(busy.key);
      rows.forEach((r, i) => (results.get(busy.key)[busy.first - seed + i] = r));
      next();
    });
    p.on('exit', (code) => {
      if (busy) failed = `a worker stopped (code ${code}) in ${busy.policy}, stage ${busy.stage}, seeds from ${busy.first}`;
      resolve();
    });
    next();
  })),
);
if (failed) {
  console.error(failed);
  process.exit(1);
}

function aggregate(values, agg = 'mean') {
  const v = [...values].sort((a, b) => a - b);
  if (agg === 'mean') return v.reduce((a, b) => a + b, 0) / v.length;
  if (agg === 'min') return v[0];
  if (agg === 'max') return v[v.length - 1];
  const m = /^p(\d+)$/.exec(agg);
  if (!m) throw new Error(`unknown agg: ${agg}`);
  return v[Math.min(v.length - 1, Math.floor((Number(m[1]) / 100) * v.length))];
}
const ACROSS = {
  'best/mean': (v) => Math.max(...v) / (v.reduce((a, b) => a + b, 0) / v.length),
  spread: (v) => Math.max(...v) - Math.min(...v),
  'largest rise': (v) => Math.max(...v.slice(1).map((x, i) => x - v[i])),
};
const inside = (x, r) => x >= (r.min ?? -Infinity) && x <= (r.max ?? Infinity);
const range = (r) => `${r.min ?? ''}..${r.max ?? ''}`;

const rows = chosen.map((g) => {
  const reached = (policy) => {
    const all = results.get(JSON.stringify([policy, g.stage ?? 1, g.seed ?? 1])).slice(0, forced || (g.games ?? 100));
    const values = all.map((r) => Number(r[g.metric]));
    if (values.some((v) => !Number.isFinite(v))) throw new Error(`${g.name}: the games report no number "${g.metric}"`);
    return { values, value: aggregate(values, g.agg) };
  };
  const { values, value: own } = reached(g.policies?.[0] ?? g.policy);
  const value = g.policies ? ACROSS[g.across](g.policies.map((p) => reached(p).value)) : g.per ? own / reached(g.per).value : own;
  const verdict = inside(value, g) ? 'ok' : g.known && inside(value, g.known) ? 'KNOWN' : 'FAIL';
  return { name: g.name, policy: g.policies ? `${g.policies.length} policies` : g.per ? `${g.policy} / ${g.per}` : g.policy, stage: g.stage ?? 1, games: values.length, what: `${g.metric} ${g.across ?? g.agg ?? 'mean'}`, value: Number(value.toFixed(4)), expected: range(g), verdict, ...(g.known && verdict !== 'ok' ? { why: `${g.known.why} (accepted ${range(g.known)})` } : {}) };
});
const cols = ['name', 'policy', 'stage', 'games', 'what', 'value', 'expected', 'verdict'];
const width = cols.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c]).length)));
const print = (r) => cols.map((c, i) => String(r[c]).padEnd(width[i])).join('  ');
console.log(print(Object.fromEntries(cols.map((c) => [c, c]))));
for (const r of rows) console.log(print(r) + (r.why ? `  ${r.why}` : ''));
const bad = rows.filter((r) => r.verdict === 'FAIL').length;
const total = [...runs.values()].reduce((a, b) => a + b, 0);
console.log(`${bad ? `${bad} gate(s) FAILED` : 'all gates pass'}; ${total} games, ${jobs} processes, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify({ rows, games: Object.fromEntries(results) }, null, 1));
process.exitCode = bad ? 1 : 0;
