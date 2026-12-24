// Balance desk: plays policies under changed numbers and prints win rates, 4 processes.
//   node tools/bots/tune.mjs --set='{"near":5}' --policies=plan:hana,plan:random --games=150 --seed=40001
// --max='{"t3":1}' changes how often a gift can be taken. Several --set are compared side by side.
import { fork } from 'node:child_process';
import { CFG, GIFT } from '../../src/sim/core.ts';
import { DRAFTS, HANDS, play } from '../../src/sim/bots.ts';

if (process.send) {
  process.on('message', ({ set, max, policy, from, count }) => {
    Object.assign(CFG, set);
    for (const [id, n] of Object.entries(max)) GIFT[id].max = n;
    const out = [];
    for (let s = from; s < from + count; s++) {
      const { S, throws } = play(policy, s);
      out.push({ win: S.win ? 1 : 0, cleared: S.cleared, score: S.score, throws, order: S.order });
    }
    process.send(out);
  });
} else {
  const all = (name) => process.argv.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));
  const THEMES = Object.keys(DRAFTS).filter((d) => d.startsWith('b_'));
  const sets = all('set').length ? all('set').map((s) => JSON.parse(s)) : [{}];
  const max = JSON.parse(all('max')[0] ?? '{}'), games = Number(all('games')[0] ?? 150), seed = Number(all('seed')[0] ?? 40001);
  const policies = (all('policies')[0] ?? [...THEMES, 'random'].map((d) => `plan:${d}`).join(',')).split(',');
  for (const p of policies) if (!HANDS[p.split(':')[0]] || !DRAFTS[p.split(':')[1]]) throw new Error(`no such policy: ${p}`);
  for (const set of sets) {
    const t0 = performance.now(), rows = new Map(policies.map((p) => [p, []])), queue = [];
    for (let i = 0; i < games; i += 10) for (const policy of policies) queue.push({ set, max, policy, from: seed + i, count: Math.min(10, games - i) });
    await Promise.all(Array.from({ length: 4 }, () => new Promise((done) => {
      const p = fork(import.meta.filename, { execArgv: ['--disable-warning=ExperimentalWarning'] });
      let job;
      const next = () => ((job = queue.shift()) ? p.send(job) : p.disconnect());
      p.on('message', (out) => (rows.get(job.policy).push(...out), next()));
      p.on('exit', done);
      next();
    })));
    console.log(`\n${JSON.stringify(set)} ${JSON.stringify(max)}  ${games} games each, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
    const rate = (r, f) => Math.round((100 * r.filter(f).length) / r.length);
    for (const [p, r] of rows) {
      const med = r.map((x) => x.score).sort((a, b) => a - b)[r.length >> 1];
      console.log(p.padEnd(16), 'win', String(rate(r, (x) => x.win)).padStart(3), ' islands>=', [1, 2, 3, 4, 5].map((k) => rate(r, (x) => x.cleared >= k)).join('/'), ' median', med.toExponential(1), ' throws', (r.reduce((a, x) => a + x.throws, 0) / r.length).toFixed(1));
    }
    const t = policies.filter((p) => p.includes(':b_')).map((p) => rate(rows.get(p), (x) => x.win));
    if (t.length) console.log('themes: average', (t.reduce((a, b) => a + b, 0) / t.length).toFixed(1), 'max/average', (Math.max(...t) / (t.reduce((a, b) => a + b, 0) / t.length)).toFixed(2));
  }
}
