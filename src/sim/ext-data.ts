/** Data rows of the content extension: island twists, leaders, the stake ladder. No code paths here. */

export type TwistId = 'mush' | 'wheel' | 'cloud' | 'ice' | 'candy';
export interface TwistDef {
  id: TwistId;
  /** Island picture it lives on (world.ts THEMES). */
  theme: string;
  name: string;
  words: string;
  /** How many twist pieces stand on the board (cloud: 1 row). */
  n: number;
  /** Goal multiplier for islands 2..5, fitted by proof/calibrate.ts so that a twist is not a difficulty. */
  goal: readonly number[];
}
export const TWISTS: Record<TwistId, TwistDef> = {
  mush: { id: 'mush', theme: 'はらっぱ', name: 'きのこ', words: 'きのこの となりに なげると ぽよん！', n: 3, goal: [0.63, 0.58, 0.57, 0.56] },
  wheel: { id: 'wheel', theme: 'さくら', name: 'かざぐるま', words: 'なげると かざぐるまが まわる', n: 2, goal: [0.91, 0.86, 0.94, 0.95] },
  cloud: { id: 'cloud', theme: 'みなみ', name: 'かぜぐも', words: 'くもの れつが ひとつ ながれる', n: 1, goal: [1.23, 1.14, 1.11, 1.18] },
  ice: { id: 'ice', theme: 'ゆき', name: 'こおり', words: 'こおりの こは まわらない', n: 7, goal: [0.95, 0.86, 0.86, 0.92] },
  candy: { id: 'candy', theme: 'おかし', name: 'にじあめ', words: 'あめに なげると その こは にじいろ', n: 8, goal: [1.06, 1.1, 1.04, 1.15] },
};

export interface LeaderDef {
  id: string;
  sp: number;
  words: string;
  /** The one knob of the rule; what it means depends on the leader. */
  k: number;
  /** Extra chance that a drawn creature is the leader's kind (its face shows up in the hand). */
  more: number;
}
/** In unlock order: the next one opens after every finished run, won or lost. */
export const LEADERS: Record<string, LeaderDef> = {
  piyo: { id: 'piyo', sp: 0, words: 'はなの よこに なげると はなびら +1', k: 1, more: 0 },
  usa: { id: 'usa', sp: 1, words: 'れんさの てん 1.5ばい', k: 1.5, more: 0 },
  nyan: { id: 'nyan', sp: 2, words: 'しまごとに なげる かず +1', k: 1, more: 0 },
  buu: { id: 'buu', sp: 3, words: '4ひき いっしょなら てん 2ばい', k: 2, more: 0 },
  pao: { id: 'pao', sp: 4, words: 'ぱおは 2ひきで はじける', k: 2, more: 0 },
  ryu: { id: 'ryu', sp: 5, words: 'りゅうを なげると まわりが 2 ふえる', k: 2, more: 0.1 },
};

export interface StakeDef {
  words: string;
  set: { goalMul?: number; buds?: number; rocks?: number; hearts?: number; offerN?: number; throws?: number; starVal?: number; open?: number; openBonus?: number; cap?: number };
}
/** Cumulative: stake n applies rows 0..n-1. */
export const STAKES: StakeDef[] = [
  { words: 'めあてが すこし たかい', set: { goalMul: 1.07 } },
  { words: 'いわが 1つ', set: { rocks: 1 } },
  { words: 'ひらいた はなの まわりは 2ばい', set: { openBonus: 2 } },
  { words: 'めあてが もっと たかい', set: { goalMul: 1.15 } },
  { words: 'ハートが ない', set: { hearts: 0 } },
  { words: 'すきな こは 4ばい', set: { starVal: 4 } },
  { words: 'いわが 3つ', set: { rocks: 3 } },
  { words: 'なげる かず 5', set: { throws: 5 } },
];
