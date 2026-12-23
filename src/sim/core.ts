/** Typed door to the rules while the design core is still moving (see design.ts). */
import * as d from './design.ts';
import type { Cell, Config, GiftDef, Gifts, Group, Island, Run, SimContext, SimResult } from './types.ts';

export const N: number = d.N;
export const F: number = d.F;
export const EMPTY: number = d.EMPTY;
export const FLOWER: number = d.FLOWER;
export const ROWS: number[] = d.ROWS;
export const CELLS = d.CELLS as Cell[];
export const NB = d.NB as number[][];
export const KING_AREA = d.KING_AREA as number[][];
export const CFG = d.CFG as Config;
export const GIFTS = d.GIFTS as GiftDef[];
export const GIFT = d.GIFT as Record<string, GiftDef>;
export const rng = d.rng as (seed: number) => () => number;
export const nearestCell = d.nearestCell as (x: number, y: number) => number;
export const findGroups = d.findGroups as (B: number[], thrown?: number, extra?: number) => Group[];
export const lv = d.lv as (g: Gifts, id: string) => number;
export const capOf = d.capOf as (g: Gifts) => number;
export const openAt = d.openAt as (g: Gifts) => number;
export const bloomOf = d.bloomOf as (petals: number[]) => number;
export const simulate = d.simulate as unknown as (isl: Pick<Island, 'board' | 'buds' | 'petals' | 'star'>, cell: number, v: number, king: boolean, ctx: SimContext, maxWaves?: number) => SimResult;
export const popSpots = d.popSpots as (isl: Island, v: number, g: Gifts) => number[];
export const createRun = d.createRun as unknown as (o?: { seed?: number; cfg?: Config }) => Run;
