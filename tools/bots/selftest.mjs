// Self-test of the bot runner: gates that must pass pass, one that must fail makes exit code 1,
// a known miss does not, and splitting the games over processes does not change a single number.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { policies } from '../../src/sim/bots.ts';

const here = import.meta.dirname;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bots-'));
const run = (...args) => {
  const r = spawnSync(process.execPath, [path.join(here, 'run.mjs'), ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
};
let bad = 0;
const check = (name, ok, more = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) {
    bad++;
    if (more) console.log(more);
  }
};
const file = (name, gates) => {
  const f = path.join(dir, name);
  fs.writeFileSync(f, JSON.stringify({ gates }));
  return f;
};
try {
  const own = run();
  console.log(own.out);
  check('the gates of this repository pass', own.code === 0);

  const metric = Object.keys((await import('../../src/sim/bots.ts')).playOne(policies[0], 1, 1))[0];
  const base = { policy: policies[0], stage: 1, games: 5, metric };
  const fail = run(`--gates=${file('fail.json', [{ ...base, name: 'cannot pass', min: 1e9 }])}`);
  check('a missed gate gives exit code 1', fail.code === 1 && fail.out.includes('FAIL'), fail.out);
  const known = run(`--gates=${file('known.json', [{ ...base, name: 'known', min: 1e9, known: { max: 1e8, why: 'self-test' } }])}`);
  check('a known miss is reported and does not fail', known.code === 0 && known.out.includes('KNOWN'), known.out);
  const worse = run(`--gates=${file('worse.json', [{ ...base, name: 'worse', min: 1e9, known: { min: 1e8, why: 'self-test' } }])}`);
  check('a known miss that got worse fails', worse.code === 1, worse.out);
  const crash = run(`--gates=${file('crash.json', [{ ...base, name: 'crash', policy: 'no-such-policy' }])}`);
  check('a crashing game gives exit code 1', crash.code === 1, crash.out);

  const a = path.join(dir, 'a.json');
  const b = path.join(dir, 'b.json');
  run('--games=24', '--jobs=1', `--json=${a}`);
  run('--games=24', '--jobs=4', `--json=${b}`);
  check('1 process and 4 processes give the same games', fs.readFileSync(a, 'utf8') === fs.readFileSync(b, 'utf8'));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exitCode = bad ? 1 : 0;
