import { describe, expect, it } from 'vitest';
import { botMove } from './bots';
import { bloomOf, CELLS, CFG, contextOf, createRun, EMPTY, F, findGroups, FLOWER, GIFT, GIFTS, KING_AREA, KING_SMALL, N, popSpots, rng, simulate, teamIdOf, teamMult, teamOf } from './core';
import type { GameEvent, Run } from './types';

const finish = (g: Run, policy: string, seed: number, watch?: (ev: GameEvent[]) => void): Run => {
  const r = rng(seed);
  for (let m = 0; !g.S.over && m < 300; m++) {
    const ev = g.cmd(botMove(policy, g.S, r, m)!);
    if (!ev) throw new Error('a bot made an impossible move');
    watch?.(ev);
  }
  return g;
};

describe('the preview tells the truth', () => {
  it('shows exactly what happens, with random teams, on 1500 throws', () => {
    let throws = 0;
    for (let seed = 1; throws < 1500; seed++) {
      const g = createRun({ seed }), r = rng(seed * 77), S = g.S;
      for (let k = 0; k < seed % 6; k++) S.gifts[GIFTS[Math.floor(r() * GIFTS.length)]!.id] = 1;
      while (!S.over) {
        if (S.phase === 'gift') {
          g.cmd({ type: 'gift', i: Math.floor(r() * 3) });
          continue;
        }
        const slot = Math.floor(r() * 3), v = S.isl.king ? S.kingV! : S.hand[slot]!, lit = popSpots(S.isl, v, S.gifts);
        const cell = lit.length && r() < 0.7 ? lit[Math.floor(r() * lit.length)]! : [...CELLS.keys()].filter((i) => S.isl.board[i] !== FLOWER)[Math.floor(r() * 30)]!;
        const bank = S.isl.bank, king = S.isl.king, shown = simulate(S.isl, cell, v, king, contextOf(S));
        const ev = g.cmd({ type: 'throw', slot, cell })!, res = ev.find((e) => e.t === 'result');
        if (res?.t !== 'result') throw new Error('no result');
        expect([res.chips, res.pops, res.petals, res.bank]).toEqual([shown.chips, shown.pops, shown.petals, bank + shown.chips]);
        if (!king) expect(lit.includes(cell)).toBe(shown.pops > 0);
        throws++;
      }
    }
  });
});

describe('a run', () => {
  it('is the same again for the same seed', () => {
    for (const seed of [3, 14, 159]) expect(finish(createRun({ seed }), 'human:match', 5).S).toEqual(finish(createRun({ seed }), 'human:match', 5).S);
  });

  it('never refills a free pop and keeps the hand mixed', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const g = createRun({ seed });
      finish(g, 'lit:random', seed, () => {
        if (g.S.phase !== 'play') return;
        expect(findGroups(g.S.isl.board)).toHaveLength(0);
        expect(g.S.isl.board).not.toContain(EMPTY);
        expect(new Set(g.S.hand).size).toBeGreaterThan(1);
      });
    }
  });

  it('always ends with the King; a lost run gets a smaller circle, its cleared banks, and no win', () => {
    let lost = 0, won = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = createRun({ seed }), all: GameEvent[] = [];
      finish(g, seed % 2 ? 'plan:match' : 'lit:random', seed, (ev) => all.push(...ev));
      const S = g.S, king = all.find((e) => e.t === 'king'), over = all.at(-1)!;
      if (king?.t !== 'king' || over.t !== 'over') throw new Error('no King');
      expect(S.isl.small).toBe(!S.win);
      expect(king.base).toBe(S.isl.bank + S.history.filter((h) => h.win).reduce((a, h) => a + h.bank, 0));
      expect(king.total).toBeGreaterThan(0);
      expect(over.win).toBe(S.win);
      if (S.win) won++;
      else {
        lost++;
        expect(over.short).toBeGreaterThan(0);
        expect(over.island).toBe(S.cleared);
      }
    }
    expect(Math.min(lost, won)).toBeGreaterThan(5);
    expect(Math.max(...KING_SMALL.map((a) => a.length))).toBe(7);
    expect(Math.max(...KING_AREA.map((a) => a.length))).toBe(19);
  });

  it('gives one replay of a lost island with the same team', () => {
    const g = createRun({ seed: 4 });
    g.S.gifts = { t5: 1 };
    g.S.isl.goal = 1e15;
    let ev: GameEvent[] = [];
    while (g.S.hearts) ev = g.cmd(botMove('random:random', g.S, rng(1), 0)!)!;
    expect(ev.at(-1)).toMatchObject({ t: 'retry', hearts: 0 });
    expect(g.S).toMatchObject({ island: 0, phase: 'play', gifts: { t5: 1 } });
    expect(g.S.isl).toMatchObject({ bank: 0, throwsLeft: CFG.throws, goal: CFG.goals[0] });
  });

  it('refuses impossible commands without changing anything', () => {
    const g = createRun({ seed: 9 }), before = JSON.stringify(g.S), flower = g.S.isl.buds[0]!;
    for (const c of [{ type: 'throw', slot: 0, cell: flower }, { type: 'throw', slot: 5, cell: 3 }, { type: 'throw', slot: 0, cell: N }, { type: 'throw', slot: 0, cell: -1 }, { type: 'gift', i: 0 }] as const) expect(g.cmd(c)).toBeNull();
    expect(JSON.stringify(g.S)).toBe(before);
  });
});

describe('teams', () => {
  it('has 31 cards with different texts of at most 14 signs, spread over the six animals', () => {
    expect(GIFTS).toHaveLength(31);
    expect(new Set(GIFTS.map((g) => g.name)).size).toBe(31);
    for (const g of GIFTS) expect([...g.name.replace(/ /g, '')].length, g.name).toBeLessThanOrEqual(14);
    for (let s = 0; s < F; s++) expect(GIFTS.filter((g) => teamIdOf(g.id) === s).length).toBeGreaterThanOrEqual(3);
  });

  it('doubles once for every animal with two cards or more', () => {
    expect(teamOf({})).toEqual({ team: -1, size: 0 });
    expect(teamMult({})).toBe(1);
    expect(teamMult({ t1: 1 })).toBe(1);
    expect(teamMult({ t1: 1, t5: 1 })).toBe(1);
    expect(teamMult({ t1: 1, p1: 1 })).toBe(2);
    expect(teamMult({ t1: 2, p1: 1, t5: 1 })).toBe(2); // a third card of an animal adds nothing
    expect(teamMult({ t1: 1, p1: 1, t5: 1, p5: 1, f0: 1 })).toBe(4);
    expect(teamOf({ t1: 2, p1: 1, t5: 1 })).toEqual({ team: 1, size: 3 });
  });

  it('always offers a card of an owned team, at any place', () => {
    const places = [0, 0, 0];
    for (let seed = 1; seed <= 60; seed++) {
      const g = createRun({ seed });
      finish(g, 'human:random', seed, (ev) => {
        const o = ev.find((e) => e.t === 'offer');
        if (o?.t !== 'offer' || !g.S.order.length) return;
        expect(new Set(o.offer).size).toBe(3);
        const own = new Set(g.S.order.map(teamIdOf)), at = o.offer.findIndex((id) => own.has(teamIdOf(id)));
        expect(at).toBeGreaterThanOrEqual(0);
        places[at]!++;
      });
    }
    expect(Math.min(...places)).toBeGreaterThan(10);
  });

  it('can start with a team', () => {
    const g = createRun({ seed: 1, team: ['t0', 'f1'] });
    expect(g.S.isl.throwsLeft).toBe(CFG.throws + CFG.more);
    expect(bloomOf(g.S.isl.petals)).toBe(9);
    expect(GIFT.t0!.name).toContain(`+${CFG.more}`);
  });
});
