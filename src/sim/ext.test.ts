/** Island twists, leaders, flags, the map: whole runs with everything mixed. */
import { describe, expect, it } from 'vitest';
import { canPlace, CFG, contextOf, createRun, EMPTY, FIRST_GOAL, FLOWER, groupsFor, LEADERS, MUSH, netMoves, popSpots, rng, ROCK, simulate, STAKES, TWISTS, WHEEL } from './core';
import type { Command, GameEvent, Run, RunOptions, SimResult } from './types';

/** A seeded mixed player: mostly lit spots, sometimes anywhere. */
function drive(g: Run, seed: number, watch?: (ev: GameEvent[], look: SimResult | null, before: number) => void): string {
  const r = rng(seed * 17 + 1), { S } = g, log: GameEvent[] = [];
  for (let n = 0; !S.over && n < 300; n++) {
    let c: Command, look: SimResult | null = null;
    if (S.phase === 'gift') c = { type: 'gift', i: Math.floor(r() * S.offer.length) };
    else if (S.phase === 'map') c = { type: 'isle', i: Math.floor(r() * 2) };
    else {
      const slot = Math.floor(r() * 3), v = S.isl.king ? S.kingV! : S.hand[slot]!;
      const lit = popSpots(S.isl, v, S.gifts, S.leader ?? null), open = S.isl.board.flatMap((b, i) => (canPlace(b) ? [i] : []));
      const list = lit.length && r() < 0.85 ? lit : open, cell = list[Math.floor(r() * list.length)]!;
      c = { type: 'throw', slot, cell };
      look = simulate(S.isl, cell, v, S.isl.king, contextOf(S));
    }
    const before = S.isl.bank, ev = g.cmd(c);
    if (!ev) throw new Error(`refused: ${JSON.stringify(c)}`);
    watch?.(ev, look, before);
    log.push(...ev);
  }
  expect(S.over).toBe(true);
  return JSON.stringify(log);
}
const leaders = [null, ...Object.keys(LEADERS)];
const mixed = (seed: number): RunOptions => ({ seed, leader: leaders[seed % leaders.length]!, stake: seed % (STAKES.length + 1), map: true });

describe('content of the islands', () => {
  it('the preview is exact and every board is settled, with all leaders, flags and twists', () => {
    const seen = new Set<string>();
    let moves = 0, bounces = 0;
    for (let seed = 1; seed <= 250; seed++) {
      const g = createRun(mixed(seed)), { S } = g;
      drive(g, seed, (ev, look, before) => {
        if (look) {
          const res = ev.find((e) => e.t === 'result');
          if (res?.t !== 'result') throw new Error('no result');
          expect([res.chips, res.petals, res.bank]).toEqual([look.chips, look.petals, before + look.chips]);
          expect(ev.filter((e) => e.t === 'wave').length).toBe(look.waves.length);
          const fill = ev.find((e) => e.t === 'refill');
          if (fill?.t === 'refill') look.B.forEach((v, i) => v !== EMPTY && expect(fill.board[i]).toBe(v));
          if (ev.some((e) => e.t === 'move')) moves++;
          bounces += look.bounced.length;
        }
        if (S.phase !== 'play') return;
        const { board, buds, twist } = S.isl;
        for (const b of buds) expect(board[b]).toBe(FLOWER);
        if (twist) seen.add(twist.id);
        if (twist?.id === 'mush' || twist?.id === 'wheel') for (const i of twist.cells) expect(board[i]).toBe(twist.id === 'mush' ? MUSH : WHEEL);
        // nothing pops by itself after a refill or on arrival
        expect(groupsFor(board, -1, 0, { leader: S.leader ?? null }).length).toBe(0);
      });
    }
    expect([...seen].sort()).toEqual(Object.keys(TWISTS).sort());
    expect(moves).toBeGreaterThan(100);
    expect(bounces).toBeGreaterThan(100);
  });

  it('the last throw of an island counts five times, in the preview and in the run; the King does not', () => {
    let last = 0, king = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = createRun(mixed(seed)), { S } = g;
      for (let m = 0; m < 200 && !S.over; m++) {
        if (S.phase === 'gift' || S.phase === 'map') {
          g.cmd({ type: S.phase === 'gift' ? 'gift' : 'isle', i: 0 });
          continue;
        }
        const { isl } = S, ctx = contextOf(S), cell = isl.board.findIndex((v) => v >= 0), v = isl.king ? S.kingV! : S.hand[1]!;
        const five = !isl.king && isl.throwsLeft === 1;
        expect(!!ctx.last).toBe(five);
        const look = simulate(isl, cell, v, isl.king, ctx), plain = simulate(isl, cell, v, isl.king, { ...ctx, last: false }), bank = isl.bank;
        expect(look.throwMult).toBe(plain.throwMult * (five ? 5 : 1));
        g.cmd({ type: 'throw', slot: 1, cell });
        if (five) {
          last++;
          expect(isl.bank).toBe(bank + look.chips);
        } else if (isl.king) king++;
      }
    }
    expect(last).toBeGreaterThan(50);
    expect(king).toBeGreaterThan(50);
  });

  it('moving everybody at once ends where the rings, one after the other, end', () => {
    let twice = 0, thrown = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const g = createRun({ seed, force: seed % 2 ? 'wheel' : 'cloud' });
      drive(g, seed, (ev) => {
        const first = ev.find((e) => e.t === 'throw');
        if (first?.t === 'throw' && !first.king) {
          const B = first.after.slice();
          thrown++;
          for (const e of ev) {
            if (e.t === 'move') {
              const net = netMoves(e.cells), was = B.slice();
              if (net.length < e.cells.length) twice++;
              for (const m of net) B[m.from] = EMPTY;
              for (const m of net) B[m.to] = was[m.from]!;
            } else if (e.t === 'wave') {
              for (const p of e.popped) {
                expect(B[p.i], `seed ${seed}`).toBe(p.v);
                B[p.i] = EMPTY;
              }
              for (const b of e.bumped) {
                expect(B[b.i]).toBe(b.from);
                B[b.i] = b.to;
              }
            } else if (e.t === 'refill') e.board.forEach((v, i) => B[i] !== EMPTY && expect(B[i]).toBe(v));
          }
        }
      });
    }
    expect(twice).toBeGreaterThan(20);
    expect(thrown).toBeGreaterThan(1000);
  });

  it('the same seed and commands give the same run', () => {
    for (let seed = 1; seed <= 60; seed++) expect(drive(createRun(mixed(seed)), seed)).toBe(drive(createRun(mixed(seed)), seed));
  });

  it('the map shows two different new islands with different favourites', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const been: string[] = [], g = createRun({ seed, map: true });
      drive(g, seed, (ev) => {
        for (const e of ev) {
          if (e.t !== 'map') continue;
          const [a, b] = e.choices;
          expect(a!.twist).not.toBe(b!.twist);
          expect(a!.star).not.toBe(b!.star);
          for (const c of e.choices) expect(been).not.toContain(c.twist);
        }
        const id = g.S.isl.twist?.id;
        if (id && !been.includes(id)) been.push(id);
      });
    }
  });

  it('only a first run has the low first goal, and flags put rocks where no creature can go', () => {
    expect(createRun({ seed: 3, first: true }).S.isl.goal).toBe(FIRST_GOAL);
    expect(createRun({ seed: 3 }).S.isl.goal).toBe(CFG.goals[0]);
    const { S } = createRun({ seed: 3, stake: 8 }), rocks = S.isl.board.filter((v) => v === ROCK).length;
    expect(rocks).toBe(3);
    expect(S.hearts).toBe(0);
    expect(canPlace(ROCK)).toBe(false);
  });
});
