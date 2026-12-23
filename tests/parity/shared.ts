/**
 * The TypeScript rules play exactly like the design core of the brief: 240 whole runs, random
 * commands (also impossible ones) and random gifts from the start, every event and every state.
 */
import { expect } from 'vitest';
import * as mine from '../../src/sim/core';
import type { Command } from '../../src/sim/types';
import * as design from '../design/core.mjs';

type Bag = Record<string, unknown>;
const drop = (o: Bag, keys: string[]): Bag => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
/** Fields that only this game has are left out of the comparison. */
const events = (ev: unknown): unknown => (ev as Bag[] | null)?.map((e) => drop(e, ['ryu', 'crowns', 'island']));
const state = (S: Bag): Bag => ({ ...drop(S, ['lost']), isl: drop(S.isl as Bag, ['small', 'twist']) });

export function sameTables(): void {
    expect(mine.CELLS).toEqual(design.CELLS);
    expect(mine.NB).toEqual(design.NB);
    expect(mine.KING_AREA).toEqual(design.KING_AREA);
    expect(mine.BUD_CELLS).toEqual(design.BUD_CELLS);
    expect(mine.GIFTS.map((g) => [g.id, g.max, g.cat, g.sp])).toEqual((design.GIFTS as mine.GiftDef[]).map((g) => [g.id, g.max, g.cat, g.sp]));
  for (const [k, v] of Object.entries(design.CFG)) expect(mine.DESIGN[k as keyof typeof mine.DESIGN], k).toEqual(v);
}

/** Plays the seeds of one quarter; four test files share the 240 runs so that they run side by side. */
export function sameRuns(from: number, to: number): void {
    let commands = 0, wins = 0;
    for (let seed = from; seed <= to; seed++) {
      const a = mine.createRun({ seed, cfg: mine.DESIGN }), b = design.createRun({ seed });
      const r = mine.rng(seed * 991 + 1);
      // two thirds of the runs own gifts from the start, so every effect is exercised
      for (let k = 0; k < (seed % 3) * 3; k++) {
        const g = mine.GIFTS[Math.floor(r() * mine.GIFTS.length)]!;
        a.S.gifts[g.id] = (b.S.gifts as Record<string, number>)[g.id] = 1 + (r() < 0.3 && g.max > 1 ? 1 : 0);
      }
      for (let m = 0; m < 90 && !a.S.over; m++) {
        const slot = Math.floor(r() * 3), v = a.S.isl.king ? a.S.kingV! : a.S.hand[slot]!;
        const lit = a.S.phase === 'play' ? mine.popSpots(a.S.isl, v, a.S.gifts) : [];
        const cell = lit.length && r() < 0.8 ? lit[Math.floor(r() * lit.length)]! : Math.floor(r() * 41) - 1;
        const cmd: Command = a.S.phase === 'gift' && r() < 0.9 ? { type: 'gift', i: Math.floor(r() * 3) } : { type: 'throw', slot, cell };
        if (JSON.stringify(events(a.cmd(cmd))) !== JSON.stringify(events(b.cmd(cmd)))) throw new Error(`seed ${seed}, command ${m}: events differ`);
        commands++;
      }
      expect(state(a.S as unknown as Bag)).toEqual(state(b.S as unknown as Bag));
      if (a.S.win) wins++;
    }
    expect(commands).toBeGreaterThan(600);
    expect(wins).toBeGreaterThan(0);
}
