import { describe, expect, it } from 'vitest';
import { ITEMS } from '../art/accessories';
import { createRun, RULES, TWISTS } from '../sim/core';
import { goalText, spoken } from './gifts';
import { dailyOf, finishRun, freshSave, goalOf, ITEM_IDS, LEADER_IDS, migrations, nextOf, openLeaders, plainPlan, planOptions, repair, type SaveData } from './progress';

const day = (s: string): Date => new Date(`${s}T12:00:00`);
const won = { score: 9_000_000, win: true, cleared: 5 }, lost = { score: 50_000, win: false, cleared: 1 };

describe('what a finished run opens', () => {
  it('one leader after every run, won or lost, and then something else is next', () => {
    const d = freshSave();
    expect(openLeaders(d)).toEqual([]);
    LEADER_IDS.forEach((id, i) => {
      expect(finishRun(d, plainPlan(i + 1), lost).leader).toBe(id);
      expect(openLeaders(d)).toEqual(LEADER_IDS.slice(0, i + 1));
    });
    const o = finishRun(d, plainPlan(9), lost);
    expect(o.leader).toBeNull();
    expect(o.next?.kind).not.toBe('leader');
  });
  it('a won run opens the next flag only at the highest flag', () => {
    const d = freshSave();
    expect(finishRun(d, plainPlan(1), won).flag).toBe(1);
    expect(finishRun(d, plainPlan(2), won).flag).toBeNull();
    expect(finishRun(d, { ...plainPlan(3), stake: 1 }, won).flag).toBe(2);
    d.stake = 8;
    expect(finishRun(d, { ...plainPlan(4), stake: 8 }, won).flag).toBeNull();
    expect(d.led).toEqual([0, 0, 0, 0, 0, 0]);
    finishRun(d, { ...plainPlan(5), leader: 'usa' }, won);
    expect(d.led[1]).toBe(1);
  });
  it('accessories come once, with their rule; every one has a picture', () => {
    expect([...ITEM_IDS].sort()).toEqual(ITEMS.map((i) => i.id).sort());
    const d = freshSave();
    d.pops = [60, 0, 0, 0, 0, 0];
    expect(finishRun(d, plainPlan(1), lost).items).toEqual(['hanakazari', 'goggle']);
    expect(finishRun(d, plainPlan(2), lost).items).toEqual([]);
    expect(goalOf(d, 'propeller')).toMatchObject({ words: 'あと 1かい あそぶ', share: 2 / 3 });
    Object.assign(d, { done: 99, wins: 99, isles: 999, gold: 99, stake: 8, pops: [9999, 9999, 9999, 9999, 9999, 9999], stamps: Array.from({ length: 20 }, (_, i) => `2026-01-${10 + i}`) });
    finishRun(d, plainPlan(3), lost);
    expect(d.got.length).toBe(ITEMS.length);
    expect(nextOf(d, 5)).toBeNull();
  });
  it('the island of the day: one stamp a day, the best of the day, and the own best stays', () => {
    const d = freshSave(), { plan } = dailyOf(day('2026-12-24'));
    expect(finishRun(d, plan, lost)).toMatchObject({ stamp: true, isBest: true, dayBest: 0 });
    expect(finishRun(d, plan, won)).toMatchObject({ stamp: false, isBest: true, dayBest: 50_000 });
    expect(finishRun(d, plan, lost)).toMatchObject({ isBest: false, dayBest: 9_000_000 });
    expect(d).toMatchObject({ best: 0, stamps: ['2026-12-24'], daily: { day: '2026-12-24', best: 9_000_000 } });
    // finished after midnight: a stamp for the old day, and today's best stays
    finishRun(d, dailyOf(day('2026-12-23')).plan, lost);
    expect(d.stamps.length).toBe(2);
    expect(d.daily!.day).toBe('2026-12-24');
  });
});

describe('the island of the day', () => {
  it('has its rule by the day of the week and a seed of its own', () => {
    const week = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'].map((s) => dailyOf(day(s)));
    expect(week.map((w) => w.plan.force)).toEqual(['mush', 'wheel', 'cloud', 'ice', 'candy', null, null]);
    expect(week.map((w) => w.plan.leader)).toEqual([null, null, null, null, null, 'usa', 'buu']);
    expect(new Set(week.map((w) => w.plan.seed)).size).toBe(7);
    expect(dailyOf(day('2026-01-01')).plan.seed).toBe(2_000_000);
    expect(dailyOf(new Date(2026, 0, 2, 0, 1)).plan.seed).toBe(2_000_001);
    expect(week[3]!.words).toBe(TWISTS.ice.words);
    for (const w of week) expect(w.plan).toMatchObject({ map: false, stake: 0, mode: 'day' });
    expect(createRun(planOptions(week[3]!.plan)).S.isl.twist ?? null).toBeNull(); // the first island stays plain
  });
});

describe('the save', () => {
  it('takes over a save of version 1', () => {
    const v1 = { runs: 9, wins: 2, best: 86_565_770, far: 5, seen: ['pw1', 't2'], told: ['pair'], music: false, effects: true, run: { rules: 2, seed: 5, cmds: [] } };
    const d = { ...freshSave(), ...migrations[1](structuredClone(v1)) } as SaveData;
    expect(repair(d)).toBe(true); // the run of the old rules is gone
    expect(d).toMatchObject({ runs: 9, done: 8, wins: 2, best: 86_565_770, stake: 1, isles: 10, taken: ['pw1', 't2'], seen: ['pw1', 't2'], music: false, run: null });
    const none = { ...freshSave(), ...migrations[1]({ runs: 1, wins: 0, best: 0, far: 0, seen: [], run: { rules: 2 } }) } as SaveData;
    expect(none.done).toBe(0);
  });
  it('survives every kind of damage', () => {
    const broken: Record<string, unknown> = {
      ...freshSave(), runs: 'x', pops: [1, 2], chain: [1, 2, 3, 4, 5, null], wear: ['silk', '', '', '', '', ''], lands: { hara: 'much', umi: 5 }, leader: 'nobody', flag: 7, stake: 99, seen: [3],
      daily: { day: 4 }, run: { rules: RULES, seed: 5, cmds: [], mode: 'day' }, dayRun: 'x',
    };
    const d = broken as unknown as SaveData;
    expect(repair(d)).toBe(true);
    expect(d).toMatchObject({ runs: 0, pops: [0, 0, 0, 0, 0, 0], chain: [0, 0, 0, 0, 0, 0], wear: ['', '', '', '', '', ''], lands: { umi: 5 }, leader: '', flag: 7, stake: 8, seen: [], daily: null, run: null, dayRun: null });
    const good = freshSave();
    good.run = { ...plainPlan(5), rules: RULES, cmds: [] };
    expect(repair(good)).toBe(false);
    expect(good.run).not.toBeNull();
  });
});

describe('numbers as words', () => {
  it('a score can be read, a goal is round and never too low', () => {
    expect([252_870_000, 63_042_420, 834_500, 100_000_000, 320].map(spoken)).toEqual(['2おく 5287まん', '6304まん', '83まん 4500', '1おく', '320']);
    expect([10_000, 25_200, 1_234_567].map(goalText)).toEqual(['1まん', '2.6まん', '124まん']);
  });
});
