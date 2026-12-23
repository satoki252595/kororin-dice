/**
 * The director: owns the run, gives every command to the rules core, and plays the events that
 * come back as a show. The core is always ahead of the picture, so the player never waits: a new
 * throw during a chain finishes the chain at once and starts.
 */
import { JOY, SAD, SPECIES } from '../art/cast';
import { KING_THEME, THEMES } from '../art/world';
import { bloomOf, canPlace, CFG, EMPTY, contextOf, createRun, FLOWER, KING_AREA, KING_SMALL, LEADERS, lv, N, NB, netMoves, openAt, popSpots, ROCK, RULES, simulate, teamIdOf, teamMult, TWISTS, rng, STAKES } from '../sim/core';
import type { TwistId } from '../sim/ext-data';
import type { Command, GameEvent, Gifts, Island, Run, RunState, Wave } from '../sim/types';
import { beforePop, kitten, lastOf, onLand, withPop } from './gags';
import { full, goalText, short, workingIn } from './gifts';
import { clamp } from './layout';
import { type Finished, type Outcome, plainPlan, planOptions, type Progress, type RunPlan } from './progress';
import type { Ui } from './ui';
import type { FlowerState, View } from './view';

export type Phase = 'title' | 'play' | 'show' | 'miss' | 'gift' | 'map' | 'over';
export interface SoundPort {
  sfx(name: string, o?: { step?: number; gain?: number; pan?: number }): void;
  /** 0 = calm, 1 = fever. */
  heat(x: number): void;
  hitStop(ms: number): void;
  /** The song: 'garden' while playing, 'menu' on the result. */
  track(id: string): void;
}
/** What one throw adds to the counts of the save. */
export interface Tally {
  pops: number[];
  chain: number[];
  gold: boolean;
  /** An island was cleared: its picture and its score. */
  isle: { theme: string; score: number } | null;
}
export interface DirectorHooks {
  /** After every command: keep the run (null = nothing to go on with). */
  save(plan: RunPlan, run: Progress | null): void;
  /** After every throw of the player. */
  count(plan: RunPlan, t: Tally): void;
  /** The run is over: enter it, and say what it opened. */
  finished(plan: RunPlan, o: Finished): Outcome;
  /** This run has a map: a quiet moment to make its pictures. */
  mapComes(): void;
  /** The run after this one. */
  again(plan: RunPlan): RunPlan;
  offered(ids: readonly string[]): void;
  gift(id: string): void;
  /** Things that are explained once: has this player seen it? `learn` remembers. */
  knows(id: string): boolean;
  learn(id: string): void;
}
type Of<T extends GameEvent['t']> = Extract<GameEvent, { t: T }>;

/** How fast a chain runs while the player already aims the next throw. */
const HURRY = 4;
/** Popped in one throw: from here on it is a festival, however many waves it took. */
const FEVER = 20;
/** Once the music is hot it stays so for at least this long, s (four bars). */
const HOT_S = 8;

export class Director {
  phase: Phase = 'title';
  run: Run;
  plan: RunPlan = plainPlan(1);
  /** Picture of the first island (it follows the months). */
  season = 0;
  /** Speed of the show: 1, or more while the player is in a hurry. */
  rate = 1;
  /** A chain is still rolling (the core has long finished it). */
  rolling = false;
  aim: { slot: number; cell: number } | null = null;
  slot = 1;
  /** Throws of this player's very first run: the thumb shows how until the first one. */
  teach = false;
  private cmds: Command[] = [];
  private finish: ((quick: boolean) => void) | null = null;
  private bank = 0;
  private petals: number[] = [];
  private team: string[] = [];
  private results: Of<'over'> | null = null;
  private onAgain: (() => void) | null = null;
  private stamp = 0;
  /** The show of the King takes no hurry. */
  private grand = false;
  /** What this run opened; it is entered in the save the moment it is decided. */
  private outcome: Outcome | null = null;
  /** Dice drawn so far on this island: which of them are golden. */
  private drawn = 0;
  /** This throw so far. */
  private chain = { pops: 0, fever: false };
  /** Until then (time of the view) no chain word covers "a flower opened". */
  private hush = 0;
  /** Favourites that popped on this island: for the tip after a miss. */
  private stars = 0;
  private hot = false;
  private hotUntil = 0;
  private clock = 0;
  /** The chains of the lit spots are counted a few per frame. */
  private job: { v: number; waves: number[] } | null = null;
  private aimKey = '';
  private readonly view: View;
  private readonly ui: Ui;
  private readonly port: SoundPort;
  private readonly hooks: DirectorHooks;

  constructor(view: View, ui: Ui, port: SoundPort, hooks: DirectorHooks) {
    this.view = view;
    this.ui = ui;
    this.port = port;
    this.hooks = hooks;
    this.run = createRun({ seed: 1 });
  }
  get S(): RunState {
    return this.run.S;
  }
  /** True when a throw would be accepted. */
  get ready(): boolean {
    return this.phase === 'play' && (this.S.phase === 'play' || this.S.phase === 'king') && !this.view.flying;
  }

  // ---------------------------------------------------------------- run and islands

  get seed(): number {
    return this.plan.seed;
  }
  start(plan: RunPlan, cmds: readonly Command[] = []): void {
    const { view, ui } = this;
    this.plan = { ...plan };
    this.run = createRun(planOptions(plan));
    this.cmds = [];
    this.stars = 0;
    for (const c of cmds) {
      const isl = this.S.isl, ev = this.run.cmd(c);
      if (!ev) continue;
      this.cmds.push(c);
      this.stars = this.S.isl === isl ? this.stars + this.starsIn(ev, isl.star) : 0;
    }
    if (this.S.over) return this.start(plan);
    this.grand = false;
    this.heat(false);
    this.team = [...this.S.order];
    this.results = null;
    this.onAgain = null;
    view.reset(plan.seed);
    view.title = false;
    this.port.track('garden');
    ui.closeSheet();
    ui.hideGifts();
    ui.hideMap();
    ui.clearWords();
    ui.showHud(true);
    ui.freeLine();
    ui.setLeader(this.S.leader ?? null);
    this.stamp++;
    if (this.S.phase === 'gift') this.showOffer(true);
    else if (this.S.phase === 'map') this.showMap(true);
    else this.enterIsland(true);
    this.hooks.save(plan, this.cmds.length ? this.progress() : null);
  }
  /** Back to the title; the run is in the save and can go on. */
  leave(): void {
    const { view, ui } = this;
    this.phase = 'title';
    this.finish = null;
    this.onAgain = null;
    this.rolling = this.grand = false;
    this.aim = null;
    this.job = null;
    this.rate = 1;
    this.stamp++;
    ui.closeSheet();
    ui.hideGifts();
    ui.hideMap();
    ui.clearWords();
    ui.hidePetals();
    ui.showHud(false);
    view.reset(1);
    view.title = true;
    view.handOn = false;
    view.setTheme(this.season, true);
    this.heat(false);
    this.port.track('menu');
  }
  private progress(): Progress {
    return { ...this.plan, rules: this.plan.rules ?? RULES, cmds: this.cmds };
  }
  /** The picture of an island: that of its twist, else the one of its number. */
  private themeOf(twist: TwistId | null, island: number, king = false): number {
    if (king) return KING_THEME;
    const at = twist ? THEMES.findIndex((t) => t.name.startsWith(TWISTS[twist].theme)) : -1;
    return at >= 0 ? at : island ? Math.min(island, KING_THEME - 1) : this.plan.first ? 0 : this.season;
  }
  /** What can be built ahead: with the map open nobody knows yet where the journey goes. */
  private get nextTheme(): number | null {
    const { S } = this;
    return S.island >= CFG.islands ? KING_THEME : this.plan.map ? null : this.themeOf(this.plan.force as TwistId | null, S.island);
  }
  private prepare(theme: number | null): void {
    if (theme !== null) this.view.prepare(theme);
  }
  private starsIn(ev: readonly GameEvent[], star: number): number {
    return ev.reduce((a, e) => a + (e.t === 'wave' ? e.popped.filter((p) => p.v === star).length : 0), 0);
  }

  /** Testers changed the run behind the show: draw what it says now. */
  adopt(): void {
    this.team = [...this.S.order];
    this.cmds = [];
    this.enterIsland(true);
  }
  grant(ids: readonly string[]): void {
    for (const id of ids) {
      this.S.gifts[id] = lv(this.S.gifts, id) + 1;
      this.S.order.push(id);
    }
    this.adopt();
  }
  look(cell: number): Record<string, number | boolean> | null {
    const { S } = this, v = S.hand[this.slot]!, t = S.isl.twist;
    if (!canPlace(S.isl.board[cell]!)) return null;
    const r = simulate(S.isl, cell, v, false, contextOf(S));
    return { pops: r.waves.length, moved: r.move?.cells.length ?? 0, bounced: r.bounced.length, held: t?.id === 'ice' ? t.cells.filter((i) => NB[cell]!.includes(i)).length : 0, candy: t?.id === 'candy' && t.cells.includes(cell) };
  }
  fakeOffer(ids: string[]): void {
    this.S.offer = ids;
    this.showOffer(true);
  }

  private enterIsland(now: boolean): void {
    const { view, ui, S } = this, isl = S.isl, king = isl.king;
    view.stopTimers();
    this.phase = 'play';
    this.rolling = false;
    this.finish = null;
    this.rate = 1;
    this.aim = null;
    this.stamp++;
    view.setTheme(this.themeOf(isl.twist?.id ?? null, S.island, king), now, king || this.plan.map ? KING_THEME : this.themeOf(this.plan.force as TwistId | null, S.island + 1, S.island + 1 >= CFG.islands));
    view.setTwist(isl.twist, isl.board.flatMap((v, i) => (v === ROCK ? [i] : [])));
    view.king = null;
    view.family = null;
    view.rays = 0;
    view.lift = 0;
    if (isl.thrown === 0) this.stars = 0;
    view.star = isl.star;
    view.power = SPECIES.map((_, v) => lv(S.gifts, `pw${v}`));
    view.kingSize = isl.small ? 1.75 : 2.35;
    view.blaze = view.kingHome = false;
    const wait = now ? 0.02 : 0.5;
    this.takeFlowers(isl);
    for (let i = 0; i < N; i++) {
      const v = isl.board[i]!;
      if (v >= 0) view.put(i, v, wait + view.layout.cells[i]!.r * 0.05 + view.layout.cells[i]!.i * 0.02, 5);
      else view.board[i] = null;
    }
    view.hand = [...S.hand];
    this.drawn = isl.thrown * 7;
    view.gold = [0, 1, 2].map(() => this.isGold());
    view.handAge = [-wait - 0.2, -wait - 0.27, -wait - 0.34];
    view.kingHand = king ? S.kingV! : -1;
    view.selected = this.slot = 1;
    view.handOn = true;
    this.bank = isl.bank;
    this.petals = [...isl.petals];
    ui.freeLine();
    ui.showHud(true);
    ui.setShelf(this.team, S.island);
    ui.setIsland({ goal: isl.goal, star: isl.star, king, starVal: this.starVal });
    ui.setLeft(isl.throwsLeft, S.hearts, king, this.lastMult);
    view.lastDie = false;
    ui.setTotals({ bank: this.bank, sum: bloomOf(this.petals) }, true);
    view.crownAt = ui.crownAt();
    this.lesson();
    this.warm();
    if (king) {
      view.rays = 0.55;
      ui.setBig(S.banks, 'さいごの ひとなげ！ おうさまを なげて！', true);
      view.later(wait + 0.3, () => {
        ui.shout('おうさま とうじょう！', { size: 34, tone: 'gold', life: 1.4 });
        this.port.sfx('king');
        view.parts.burst('star', 0, 1.5, 2.5, { n: 26, speed: 5, up: 5, size: 0.5, colors: ['#fff36b', '#ffffff'], life: 1 });
      });
    } else if (isl.thrown === 0) {
      view.later(wait + 0.62, () => {
        view.thump(0, 0, 0.8);
        if (isl.twist) ui.shout(TWISTS[isl.twist.id].words, { size: 32, tone: 'gold', life: 1.7, tilt: -3 });
        else ui.shout(view.themeName, { size: 36, tone: 'gold', life: 0.9 });
        ui.shout(`ほしは ${SPECIES[isl.star]!.name}！ ${this.starVal}ばい！`, { size: 32, tone: 'white', life: 1, wait: true });
        // the newest rule of the flag, once per run
        if (this.plan.stake && !S.island && !this.cmds.length) ui.shout(`はた ${this.plan.stake}：${STAKES[this.plan.stake - 1]!.words}`, { size: 30, tone: 'pink', life: 1.7, tilt: -3, wait: true });
        this.port.sfx('land', { gain: 0.7 });
      });
      if (S.leader === 'nyan') view.later(wait + 0.8, () => this.work('lead'));
      for (const [id, at] of [['f0', 0], ['f1', 1], ['f4', 2], ['t0', 3]] as const) if (lv(S.gifts, id)) view.later(wait + 0.7 + at * 0.12, () => this.work(id));
    }
    if (isl.thrown) view.later(wait + 0.6, () => this.lastCall());
    // the islets of the map are drawn while the player looks at the first island of a run with a map
    if (this.plan.map && !king) this.hooks.mapComes();
    this.showLit();
  }

  /** The music gets hot when it matters: half of the goal, the last die, the King. */
  private warm(): void {
    const isl = this.S.isl;
    if (isl.king || isl.throwsLeft === 1 || isl.bank * bloomOf(isl.petals) >= 0.5 * isl.goal) this.heat(true);
    else if (this.clock >= this.hotUntil) this.heat(false);
  }
  private heat(on: boolean): void {
    if (on && !this.hot) this.hotUntil = this.clock + HOT_S;
    this.hot = on;
    this.port.heat(on ? 1 : 0);
  }
  /** Time stands still for a moment, unless the player is in a hurry. */
  private hold(ms: number): void {
    if (this.rate === 1) this.port.hitStop(ms);
  }
  /**
   * The first island of the very first run says how the dice work: one line before the first
   * throw, and who comes after whom, in the empty shelf, where it covers nobody.
   */
  private lesson(): void {
    const on = this.teach && this.S.island === 0 && !this.S.isl.king;
    this.ui.setNote(on && !this.cmds.length ? 'なげると まわりが つぎの こに かわる' : null);
    this.ui.setOrder(on);
  }
  /** What the throw that comes now counts: 5 for the last one of an island. */
  private get lastMult(): number {
    const { S } = this;
    return !S.isl.king && S.isl.throwsLeft === 1 ? (S.cfg ?? CFG).last ?? 1 : 1;
  }
  /** The last die of the island: it glows, and everybody hears what it is worth. */
  private lastCall(): void {
    const n = this.lastMult;
    this.view.lastDie = n > 1;
    if (n <= 1) return;
    this.ui.shout(`さいごの なげ！ てん ${n}ばい`, { size: 28, tone: 'hot', life: 1.5, tilt: -3, wait: true });
    this.port.sfx('goal');
  }
  private get starVal(): number {
    return (this.S.cfg ?? CFG).starVal;
  }
  /** One die in 25 is golden: only for the eye, from a stream of its own. The very first run gets one at once. */
  private isGold(): boolean {
    const n = this.drawn++;
    if (this.teach && this.S.island === 0) return this.cmds.length === 1;
    return rng(this.seed * 31 + 7 + this.S.island * 7919 + n * 104729)() < 1 / 25;
  }
  private takeFlowers(isl: Island): void {
    const open = openAt(this.S.gifts);
    this.view.flowers = isl.buds.map((cell, n): FlowerState => ({ cell, petals: isl.petals[n]!, shown: isl.petals[n]!, open: isl.petals[n]! >= open, joy: 0 }));
  }
  private showLit(): void {
    const { S, view } = this;
    view.lit = this.phase === 'play' && !this.rolling && !S.isl.king && S.hand[this.slot] !== undefined ? popSpots(S.isl, S.hand[this.slot]!, S.gifts, S.leader ?? null) : [];
    view.strong = [];
    view.faint = [];
    this.job = view.lit.length ? { v: S.hand[this.slot]!, waves: [] } : null;
    this.showHint();
  }
  /** A ring for long chains only: three waves or more, or the longest there is. */
  private countChains(): void {
    const { job, view, S } = this;
    if (!job) return;
    const ctx = contextOf(S);
    for (let n = 0; n < 8 && job.waves.length < view.lit.length; n++) job.waves.push(simulate(S.isl, view.lit[job.waves.length]!, job.v, false, ctx).waves.length);
    if (job.waves.length < view.lit.length) return;
    this.job = null;
    const long = Math.min(3, Math.max(...job.waves));
    view.strong = view.lit.filter((_, i) => job.waves[i]! >= long);
    view.faint = view.lit.filter((_, i) => job.waves[i] === 2 && long > 2);
    this.showHint();
  }
  private showHint(): void {
    const hint = this.teach && this.cmds.length === 0 && this.phase === 'play';
    this.view.hint = hint ? { slot: this.slot, cell: this.hintCell() } : null;
  }
  private hintCell(): number {
    const { view } = this;
    const spots = view.strong.length ? view.strong : view.lit;
    return spots.length ? spots.reduce((a, b) => (Math.abs(b - 19) < Math.abs(a - 19) ? b : a)) : 19;
  }
  private work(id: string): void {
    this.ui.work(id);
    if (id === 'p4') this.view.later(0.75, () => this.ui.work('crown')); // the ぱお are in the crown
    this.port.sfx('work');
  }

  // ---------------------------------------------------------------- commands

  /** Every command of the player, the bots and `__dbg.act` comes through here. */
  act(cmd: unknown): boolean {
    const c = cmd as { type?: string; slot?: number; cell?: number; i?: number };
    switch (c.type) {
      case 'throw':
        return this.throwDie(c.slot ?? this.slot, c.cell ?? -1);
      case 'aim':
        return this.setAim(c.cell === undefined || c.cell < 0 ? null : { slot: c.slot ?? this.slot, cell: c.cell });
      case 'gift':
        return this.takeGift(c.i ?? 0);
      case 'isle':
        return this.takeIsle(c.i ?? 0);
      case 'again':
        return this.again();
      case 'hurry':
        return this.hurry();
      default:
        return false;
    }
  }

  select(slot: number): void {
    if (slot === this.slot || this.S.isl.king) return;
    this.slot = this.view.selected = slot;
    this.showLit();
  }
  setAim(a: { slot: number; cell: number } | null): boolean {
    if (a && (!this.ready || !canPlace(this.S.isl.board[a.cell]!))) a = null;
    if (a) this.select(a.slot);
    if (a && !this.aim && !this.rolling && this.phase === 'play') this.ui.clearWords(); // now the board counts
    this.aim = a;
    // the chain on the lawn hurries up while the next throw is being aimed
    if (this.phase === 'play') this.rate = a && this.rolling ? HURRY : 1;
    return !!a;
  }
  hurry(): boolean {
    if (this.phase !== 'show' || this.grand) return false;
    this.rate = 6;
    return true;
  }
  again(): boolean {
    const f = this.onAgain;
    if (!f) return false;
    this.onAgain = null;
    this.port.sfx('tap');
    f();
    return true;
  }

  private throwDie(slot: number, cell: number): boolean {
    if (!this.ready) return false;
    this.settle();
    const { view, ui, S } = this, isl = S.isl, king = isl.king;
    if (king) slot = 1;
    const v = king ? S.kingV! : S.hand[slot];
    const old = isl.board.slice(), first = isl.thrown === 0, island = S.island, gifts: Gifts = { ...S.gifts }, gold = !king && view.gold[slot]!;
    const cmd: Command = { type: 'throw', slot, cell };
    const ev = this.run.cmd(cmd);
    if (!ev || v === undefined) return false;
    this.cmds.push(cmd);
    // the score is safe before the show begins, whatever happens to the page meanwhile
    this.hooks.count(this.plan, this.tally(ev, gold));
    if (S.over) this.outcome = this.hooks.finished(this.plan, { score: S.score, win: S.win, cleared: S.cleared });
    this.hooks.save(this.plan, S.over ? null : this.progress());
    this.aim = null;
    view.hint = null;
    view.lit = [];
    this.stamp++;
    this.rolling = true;
    this.rate = 1;
    this.job = null;
    this.chain = { pops: 0, fever: false };
    this.stars += this.starsIn(ev, isl.star);
    this.lesson();
    this.results = (ev.find((e) => e.t === 'over') as Of<'over'>) ?? null;
    this.port.sfx('whoosh', { pan: (slot - 1) * 0.4 });
    if (king) {
      this.phase = 'show';
      this.playKing(v, cell, ev);
      return true;
    }
    view.hand[slot] = -1;
    view.gold[slot] = view.lastDie = false;
    const left = Math.max(0, (S.isl === isl ? isl.throwsLeft : 0));
    ui.setLeft(S.isl === isl ? left : isl.throwsLeft, S.hearts, false);
    const bloom = ev.find((e) => e.t === 'bloom') as Of<'bloom'> | undefined;
    if (bloom) this.phase = 'show';
    view.blaze = first && lv(gifts, 't3') > 0;
    view.throwDie(slot, v, cell, 0.32, gold, () => this.land(cell, v, ev, { old, first, gifts, island, bloom, isl, slot, gold }));
    this.finish = (quick) => this.endThrow(ev, isl, slot, quick);
    return true;
  }

  /** For the counts of the picture book. */
  private tally(ev: readonly GameEvent[], gold: boolean): Tally {
    const t: Tally = { pops: [0, 0, 0, 0, 0, 0], chain: [0, 0, 0, 0, 0, 0], gold: false, isle: null };
    for (const e of ev) {
      if (e.t === 'wave') {
        for (const p of e.popped) {
          t.pops[p.v]!++;
          t.chain[p.v] = Math.max(t.chain[p.v]!, e.k);
        }
        t.gold = gold;
      } else if (e.t === 'bloom' && e.win) t.isle = { theme: this.view.themeId, score: e.total };
    }
    return t;
  }

  private land(cell: number, v: number, ev: readonly GameEvent[], o: { old: number[]; first: boolean; gifts: Gifts; island: number; bloom: Of<'bloom'> | undefined; isl: Island; slot: number; gold: boolean }): void {
    const { view } = this, c = view.layout.cells[cell]!;
    const t = ev.find((e) => e.t === 'throw') as Of<'throw'>;
    view.launch(cell, 0.6);
    view.put(cell, v, -1);
    const e = view.board[cell]!;
    e.land = 0;
    e.flash = 0.7;
    e.mood = JOY;
    e.moodT = 0.4;
    e.gold = o.gold;
    view.thump(c.x, c.z, 1);
    view.rings.wave(c.x, c.z, 1.9, '#ffffff', 0.4);
    view.parts.burst('puff', c.x, 0.15, c.z, { n: 10, speed: 2.6, up: 1, size: 0.42, life: 0.4, gravity: 1, colors: ['#ffffff', '#f2ffd8'] });
    view.kick(0.35);
    this.port.sfx('land', { pan: this.pan(c.x) });
    view.blaze = false;
    for (const id of onLand(view, v, cell, o.gifts, o.first)) this.work(id);
    // the very first throw goes slowly: one neighbour after the other moves on by one
    const slow = this.teach && this.cmds.length === 1, { leader } = this.S, twist = view.twist;
    // first the ring of the die itself, then the rings of the mushrooms it touched
    const own = new Set<number>(), boing = t.bounced?.length ? 0.28 : 0;
    t.bumped.forEach((b, i) => {
      const direct = NB[cell]!.includes(b.i) && !own.has(b.i);
      if (direct) own.add(b.i);
      const m = direct ? cell : t.bounced!.find((k) => NB[k]!.includes(b.i))!, from = view.layout.cells[m]!;
      const d = slow ? 0.2 + i * 0.25 : 0.02 + (i % 6) * 0.01 + (direct ? 0 : boing + 0.08), at = view.layout.cells[b.i]!;
      if (direct) view.roll(b.i, b.to, c.x, c.z, d);
      else view.later(d, () => view.roll(b.i, b.to, from.x, from.z, 0));
      view.later(d + 0.16, () => {
        this.port.sfx('flip', { step: b.to, gain: slow ? 1 : 0.6, pan: this.pan(at.x) });
        if (!slow) return;
        const p = view.layout.screenOf(at.x, 1.25, at.z);
        this.ui.tag('+1', p.x, p.y);
      });
    });
    const waves = ev.filter((e_): e_ is Of<'wave'> => e_.t === 'wave'), all = this.share(ev);
    for (const m of t.bounced ?? []) view.later(boing, () => {
      view.bounce(m);
      this.port.sfx('boing', { pan: this.pan(view.layout.cells[m]!.x) });
    });
    if (twist?.id === 'ice') {
      // who sits on ice only shivers
      const held = twist.cells.filter((i) => NB[cell]!.includes(i) && view.board[i]);
      for (const i of held) view.later(0.1, () => {
        const at = view.layout.cells[i]!, k = view.board[i];
        if (k) k.land = 0.18;
        view.parts.burst('spark', at.x, 0.4, at.z + 0.3, { n: 5, speed: 1.4, up: 1.6, size: 0.34, life: 0.45, gravity: 1, colors: ['#ffffff', '#a5e6ff'] });
      });
      if (held.length) this.port.sfx('ice', { pan: this.pan(c.x) });
    }
    if (twist?.id === 'candy' && twist.cells.includes(cell)) {
      SPECIES.forEach((s, i) => view.rings.wave(c.x, c.z, 1.1 + i * 0.28, s.body, 0.5, i * 0.045));
      this.port.sfx('candy');
    }
    if ((leader === 'ryu' && v === 5) || (leader === 'piyo' && o.isl.buds.some((b) => NB[b]!.includes(cell)))) this.work('lead');
    let d = 0.26 + (boing ? boing + 0.14 : 0);
    if (slow) {
      d = 0.3 + t.bumped.length * 0.25;
      const first = waves[0];
      if (first) {
        view.later(d, () => {
          view.family = { cells: first.popped.map((p) => p.i), until: view.T + 0.95 };
          this.ui.shout(`${Math.max(...first.sizes)}ひき そろった！`, { size: 36, tone: 'pink', life: 0.95 });
          this.port.sfx('aimhit', { step: 4 });
        });
        d += 0.85;
      }
    }
    const board = t.after.slice();
    for (const w of ev) {
      if (w.t === 'move') {
        // the pops have settled and everybody has turned: now the island itself moves
        if (!waves.length) d += 0.14;
        view.later(d, () => this.moveOn(w.cells, o.isl));
        d += 0.56;
      }
      if (w.t !== 'wave') continue;
      view.later(d, () => this.wave(w, waves.length, o.gifts, all, { thrownCell: cell, board: board.slice(), petals: this.petals, buds: o.isl.buds }));
      d += Math.max(0.42, 0.62 - w.k * 0.035);
    }
    view.later(waves.length ? d - 0.04 : d, () => {
      const f = this.finish;
      this.finish = null;
      f?.(false);
      // the last throw of the island: its five times is seen before the flowers open
      const r = ev.find((e) => e.t === 'result') as Of<'result'>, five = (this.S.cfg?.last ?? 1) > 1 && !o.isl.throwsLeft && r.pops > 0;
      if (o.bloom) view.later(five ? 0.7 : 0.12, () => this.playBloom(o.bloom!, ev, o.island));
    });
  }
  private moveOn(cells: Of<'move'>['cells'], isl: Island): void {
    const { view, port } = this, wind = isl.twist?.id === 'cloud';
    view.slide(netMoves(cells));
    view.twist = isl.twist;
    port.sfx(wind ? 'wind' : 'whirl');
    if (wind) return;
    for (const i of isl.twist?.cells ?? []) view.rings.wave(view.layout.cells[i]!.x, view.layout.cells[i]!.z, 1.7, '#ffa6cf', 0.5);
  }
  /** What the team makes of every てん of this throw (all but the multiplier shouted at its end). */
  private share(ev: readonly GameEvent[]): number {
    const r = ev.find((e) => e.t === 'result') as Of<'result'>, sum = ev.reduce((a, e) => a + (e.t === 'wave' ? e.chips : 0), 0);
    return sum ? r.chips / r.mult / sum : 1;
  }
  private pan(x: number): number {
    return clamp(x / 5, -0.6, 0.6);
  }

  /** One pop with everything it does: leave, feed the flowers, turn the next ring. */
  private wave(w: Wave, of: number, gifts: Gifts, all: number, o: { thrownCell: number; board: readonly number[]; petals: readonly number[]; buds: readonly number[] }): void {
    const { view, ui, port } = this, cells = view.layout.cells;
    const n = w.popped.length, { chain } = this;
    chain.pops += n;
    const count = chain.pops, fever = !chain.fever && (n >= 14 || count >= FEVER), tier = fever ? 3 : n >= 7 ? 2 : 1;
    chain.fever ||= fever;
    let cx = 0, cz = 0;
    for (const p of w.popped) {
      view.swell(p.i, p.v);
      cx += cells[p.i]!.x / n;
      cz += cells[p.i]!.z / n;
    }
    const busy = !!this.aim;
    beforePop(view, w, gifts);
    view.later(0.17, () => {
      for (const p of w.popped) this.burst(p.i, p.v, tier);
      withPop(view, w, gifts, { board: o.board, thrown: o.thrownCell, at: { x: cx, z: cz } });
      view.thump(cx, cz, 0.6 + tier * 0.3);
      view.kick(0.16 + tier * 0.2, tier * 0.014);
      port.sfx('pop', { step: Math.min(14, w.k - 1), pan: this.pan(cx) });
      if (tier > 1) port.sfx('boom', { gain: tier === 3 ? 1 : 0.6 });
      if (w.k > 2) this.hold(w.k === 3 ? 40 : w.k === 4 ? 60 : 80);
      if (tier === 3) {
        view.rays = 1;
        ui.flashNow(0.3);
        view.parts.rain(90, 3.4, 7, 4);
        view.later(1.3, () => {
          if (this.phase === 'play') view.rays = 0;
        });
      }
      if (!busy && (fever || view.T >= this.hush)) {
        const text = tier === 3 ? 'はなころ フィーバー！' : w.k > 1 ? `${w.k} れんさ！` : tier === 2 ? 'ぽぽぽーん！' : 'ぽん！';
        ui.shout(text, { size: 28 + tier * 7 + Math.min(4, w.k - 1) * 3, tone: tier === 3 ? 'hot' : tier === 2 || w.k > 2 ? 'gold' : 'white', life: 0.7 });
      }
      const at = view.layout.screenOf(cx, 1.2, cz);
      const chips = Math.round(w.chips * all);
      ui.gain(`+${full(chips)}`, at.x, at.y, count);
      this.bank += chips;
      this.feed(w.petalUp, cx, cz, gifts);
      ui.setTotals({ bank: this.bank, sum: bloomOf(this.petals) });
      workingIn(w, gifts, o).forEach((id, i) => view.later(i * 0.07, () => this.work(id)));
      this.leads(w);
      w.bumped.forEach((b, i) => {
        const d = 0.02 + (i % 7) * 0.012;
        view.roll(b.i, b.to, cx, cz, d);
        if (i < 6) view.later(d + 0.16, () => port.sfx('flip', { step: b.to, gain: 0.45, pan: this.pan(cells[b.i]!.x) }));
      });
      if (w.k === of && of >= 3) view.feel(JOY, 0.9, 0.6);
    });
  }
  /** Did the leader's rule make this wave bigger? */
  private leads(w: Wave): void {
    const { view } = this, { leader } = this.S;
    if (leader === 'pao') {
      const two = w.popped.filter((p) => p.v === LEADERS.pao!.sp);
      const a = two.find((p) => two.some((q) => NB[p.i]!.includes(q.i))), b = a && two.find((q) => NB[a.i]!.includes(q.i));
      if (!a || !b) return;
      const p = view.layout.cells[a.i]!, q = view.layout.cells[b.i]!;
      view.parts.burst('heart', (p.x + q.x) / 2, 1, (p.z + q.z) / 2, { n: 2, speed: 0.6, up: 3, size: 0.5, life: 0.8, gravity: 1, colors: ['#ff6fa8'], upright: true });
    } else if (!((leader === 'usa' && w.k > 1) || (leader === 'buu' && w.sizes.some((s) => s >= 4)))) return;
    this.work('lead');
  }
  private burst(i: number, v: number, tier: number): void {
    const { view } = this, c = view.layout.cells[i]!, sp = SPECIES[v]!;
    if (view.board[i]?.gold) {
      view.parts.burst('confetti', c.x, 0.9, c.z, { n: 46, speed: 5, up: 9, size: 0.2, life: 1.3, colors: ['#ffd21f', '#fff3a8', '#ffb800'] });
      view.parts.burst('star', c.x, 0.9, c.z, { n: 12, speed: 4, up: 7, size: 0.5, life: 1, colors: ['#ffd21f', '#ffffff'] });
      this.port.sfx('goal', { gain: 0.8 });
    }
    view.launch(i, tier / 2);
    view.parts.burst('confetti', c.x, 0.7, c.z, { n: 3 + tier * 2, speed: 3, up: 6, size: 0.17, colors: [sp.body, sp.rim, '#ffffff'], life: 0.9 });
    view.parts.burst('star', c.x, 0.7, c.z, { n: 1 + tier, speed: 2.4, up: 4, size: v === view.star ? 0.5 : 0.34, colors: ['#fff36b', '#ffffff'], life: 0.6, gravity: 6 });
    view.parts.burst('puff', c.x, 0.4, c.z, { n: 2, speed: 0.6, up: 0.4, size: 0.8, life: 0.22, gravity: 0, colors: [sp.rim] });
    view.rings.wave(c.x, c.z, 0.85, '#ffffff', 0.3);
    if (tier > 1) view.mini(v, c.x, c.z, tier - 1);
  }
  private feed(ups: readonly { n: number; up: number; to: number }[], x: number, z: number, gifts: Gifts): void {
    const { view, port } = this, open = openAt(gifts);
    for (const u of ups) {
      view.petalsTo(u.n, Math.min(6, u.up), x, z);
      this.petals[u.n] = u.to;
      const f = view.flowers[u.n]!;
      view.later(0.36, () => {
        f.petals = Math.max(f.petals, u.to);
        f.joy = 1;
        port.sfx('petal', { step: Math.min(12, u.to) });
        if (!f.open && u.to >= open) {
          f.open = true;
          const c = view.layout.cells[f.cell]!;
          port.sfx('open');
          view.parts.burst('petal', c.x, 0.7, c.z, { n: 14, speed: 3, up: 4, size: 0.3, life: 0.9, gravity: 4, colors: ['#ff5fa8', '#ffb5d8', '#ffffff'] });
          view.rings.wave(c.x, c.z, 1.7, '#ffd21f', 0.5);
          this.hold(100);
          this.hush = view.T + 0.5;
          this.ui.shout('はなが さいた！', { tone: 'pink', size: 34, life: 0.8 });
          if (this.phase === 'play' && !this.hooks.knows('flower')) {
            this.hooks.learn('flower');
            this.hush = view.T + 1.7;
            this.ui.shout(`はなの そばは ${CFG.openBonus}ばい！`, { tone: 'white', size: 30, life: 1.1, wait: true });
          }
        }
      });
    }
  }

  /** The chain is over (or cut short): the picture becomes exactly what the core says. */
  private endThrow(ev: readonly GameEvent[], isl: Island, slot: number, quick = false): void {
    const { view, ui, S, port } = this;
    const r = ev.find((e) => e.t === 'result') as Of<'result'>, last = S.isl !== isl || S.phase !== 'play';
    const refill = ev.find((e) => e.t === 'refill') as Of<'refill'>;
    this.rolling = last;
    this.rate = 1;
    view.standAll();
    view.twist = isl.twist;
    this.bank = r.bank;
    const extra = r.petals.map((p, n) => ({ n, up: p - this.petals[n]!, to: p })).filter((u) => u.up > 0);
    const waves = ev.filter((e): e is Of<'wave'> => e.t === 'wave');
    if (extra.length) {
      const from = lastOf(view, waves, 0);
      this.feed(extra, from.x, from.z, S.gifts);
      if (r.watered < 0 && !quick && lv(S.gifts, 'p0')) this.work('p0');
    }
    this.petals = [...r.petals];
    ui.setTotals({ bank: this.bank, sum: bloomOf(this.petals) });
    if (r.mult > 1 && r.pops) {
      if (last) ui.clearWords(); // no word before it may take its moment
      ui.shout(`てん ${r.mult}ばい！`, { size: 40, tone: 'gold', life: 0.8, wait: true });
      port.sfx('step', { step: 4 });
      view.feel(JOY, 0.7);
      for (const id of ['t3', 't5', 'p3']) if (lv(S.gifts, id) && (id !== 't3' || isl.thrown === 1)) this.work(id);
    }
    if (!r.pops) {
      port.sfx('miss');
      if (r.watered >= 0) ui.shout('はなに おみず！', { size: 28, tone: 'pink', life: 0.7 });
    }
    const board = refill.board;
    let n = 0;
    for (let i = 0; i < N; i++) {
      const v = board[i]!;
      if (v < 0) {
        view.board[i] = null;
        continue;
      }
      const e = view.board[i];
      if (!e || refill.cells.includes(i)) view.put(i, v, 0.02 + n++ * 0.018);
      else if (e.act?.type === 'roll' ? e.act.to !== v : e.v !== v) view.roll(i, v, e.x - 1, e.z, 0);
    }
    if (ev.some((e) => e.t === 'bonus')) {
      ui.shout('もう ひとなげ！', { size: 36, tone: 'gold', life: 1 });
      this.work('p2');
      if (!quick && !last) kitten(view, lastOf(view, waves, 2), slot, () => {
        view.handAge[slot] = 0;
        port.sfx('pick');
      });
    }
    if (last) {
      view.handAge[slot] = -9;
      return;
    }
    view.hand = [...S.hand];
    view.gold[slot] = this.isGold();
    // a die that the kitten brings appears when it arrives
    view.handAge[slot] = !quick && ev.some((e) => e.t === 'bonus') ? -0.8 : 0;
    port.sfx('refill', { gain: 0.5 });
    ui.setLeft(isl.throwsLeft, S.hearts, false, this.lastMult);
    this.lastCall();
    // animals of a "よく でる" gift arrive with a sparkle
    for (let v = 0; v < 6; v++) {
      const mine = lv(S.gifts, `mo${v}`) && !quick ? refill.cells.filter((i) => board[i] === v) : [];
      if (mine.length < 2) continue;
      this.work(`mo${v}`);
      for (const i of mine) view.later(0.4, () => view.parts.burst('spark', view.layout.cells[i]!.x, 0.9, view.layout.cells[i]!.z, { n: 3, speed: 1.4, up: 2.4, size: 0.4, life: 0.5, gravity: 3, colors: ['#ffffff', SPECIES[v]!.rim] }));
    }
    this.warm();
    this.stamp++;
    this.showLit();
  }

  /** Finish the running chain at once (the next throw is already flying). */
  private settle(): void {
    const f = this.finish;
    if (!f) return;
    this.finish = null;
    this.view.stopTimers();
    for (const [n, p] of this.petals.entries()) this.view.flowers[n]!.petals = p;
    f(true);
    this.view.stopTimers();
    this.takeFlowers(this.S.isl);
    for (const e of this.view.board) if (e?.act?.type === 'drop') e.act.t = Math.max(e.act.t, -0.02);
    this.ui.clearWords();
  }

  // ---------------------------------------------------------------- the bloom

  /** てん × はな, flower by flower, with rising notes: the drum roll of every island. */
  private playBloom(b: Of<'bloom'>, ev: readonly GameEvent[], island: number): void {
    const { view, ui, port } = this;
    this.phase = 'show';
    this.rate = 1;
    view.handOn = true;
    this.heat(true);
    ui.clearWords();
    ui.shout('はな ひらけ！', { size: 38, tone: 'pink', life: 0.9 });
    port.sfx('bloom');
    // the big number was counted during play: it stands, and only its line says where it comes from
    ui.setBig(b.reached, `てん ${full(b.bank)} × <em>✿</em>0`);
    let d = 0.24;
    const ticks = Math.min(7, b.mult);
    b.petals.forEach((count, n) => view.later(d + n * 0.04, () => {
      const f = view.flowers[n];
      if (f) f.joy = 1.6;
      view.petalsUp(n, Math.min(10, count));
    }));
    for (let t = 1; t <= ticks; t++) view.later(d + (t * 0.35) / ticks, () => {
      ui.setBig(b.reached, `てん ${full(b.bank)} × <em>✿</em>${Math.round((b.mult * t) / ticks)}`);
      port.sfx('step', { step: t });
      if (t < ticks) return;
      this.hold(80);
      view.kick(0.4, 0.02);
      if (!b.win) return;
      port.sfx('goal');
      ui.flashNow(0.22);
    });
    d += 0.35 + 0.16;
    if (!b.win) {
      view.later(d + 0.25, () => this.playMiss(b, ev, island));
      return;
    }
    view.later(d, () => {
      ui.shout('しま クリア！', { size: 46, tone: 'hot', life: 1.5 });
      port.sfx('clear');
      ui.flashNow(0.3);
      view.rays = 1;
      view.kick(0.8, 0.04);
      view.feel(JOY, 4);
      view.parts.rain(110, 3.4, 8, 4);
      for (const [n, f] of view.flowers.entries()) view.later(n * 0.08, () => void (f.joy = 1.4));
    });
    // every die that was not needed goes up as a firework, and the points grow with each
    d += 0.22;
    const gap = Math.min(0.16, 0.55 / Math.max(1, b.spare));
    for (let k = 1; k <= b.spare; k++) {
      view.later(d + (k - 1) * gap, () => {
        const slot = (k - 1) % 3, v = view.hand[slot]! >= 0 ? view.hand[slot]! : (k * 2) % 6;
        view.firework(slot, v, (k % 2 ? -1 : 1) * (0.5 + (k % 3) * 0.7), -1.5 + (k % 4) * 0.6);
        view.handAge[slot] = 0;
        ui.setLeft(b.spare - k, this.S.hearts, false);
      });
      view.later(d + (k - 1) * gap + 0.34, () => {
        port.sfx('firework', { step: k });
        ui.setBig(b.reached * (1 + k), `あまり ${b.spare}こで ×${1 + k}`);
        ui.shout(`×${1 + k}`, { size: 44 + k * 7, tone: 'hot', life: 0.7, tilt: 6 });
      });
    }
    d += b.spare ? b.spare * gap + 0.4 : 0.35;
    view.later(Math.max(d - 0.5, 0.1), () => this.prepare(this.nextTheme));
    view.later(d + 0.2, () => this.showOffer(false));
  }

  private playMiss(b: Of<'bloom'>, ev: readonly GameEvent[], island: number): void {
    const { view, ui, port } = this;
    view.feel(SAD, 60);
    view.lift = Math.min(70, view.layout.H * 0.1);
    view.rays = 0;
    this.heat(false);
    port.sfx('fail');
    const lack = Math.max(1, b.goal - b.total), share = b.total / b.goal;
    if (ev.some((e) => e.t === 'retry')) {
      this.phase = 'miss';
      view.handOn = false;
      const star = SPECIES[view.star]!.name;
      const tip = bloomOf(b.petals) < 12 ? 'はなの そばで はじけさせよう' : !this.stars ? `${star}を はじけさせると ${this.starVal}ばい` : 'ながい れんさを ねらおう';
      ui.showMiss({ lack, goal: b.goal, share, tip });
      this.onAgain = () => {
        ui.closeSheet();
        this.enterIsland(true);
      };
      return;
    }
    // no island is left to try, but the King still comes: nobody goes home without fireworks
    this.phase = 'show';
    view.handOn = false;
    ui.setBig(b.total, `しま ${island + 1} の めあてまで あと ${full(lack)}`, true);
    ui.shout(share > 0.7 ? 'おしい！' : 'もう ちょっと！', { size: 42, tone: 'white', life: 0.5 });
    view.prepare(KING_THEME);
    view.later(0.5, () => {
      ui.shout('でも おうさまが くるよ！', { size: 34, tone: 'gold', life: 0.75 });
      view.feel(JOY, 2);
      view.rays = 0.5;
      port.sfx('offer');
    });
    view.later(1.05, () => {
      for (let c = 0; c < N; c++) view.launch(c, 0.3);
      ui.hidePetals();
      port.sfx('travel');
    });
    view.later(1.2, () => this.enterIsland(false));
  }

  // ---------------------------------------------------------------- gifts

  private showOffer(now: boolean): void {
    const { view, ui, S } = this;
    this.phase = 'gift';
    this.rate = 1;
    if (now) {
      this.stand();
    }
    view.handOn = false;
    view.lift = Math.min(90, view.layout.H * 0.12);
    view.rays = 0.35;
    this.heat(false);
    this.port.sfx('offer');
    this.hooks.offered(S.offer);
    const toKing = S.island >= CFG.islands, next = this.nextTheme;
    ui.showGifts(S.offer, S.order, {
      ...(this.hooks.knows('pair') ? {} : { tip: 'おなじ なかま 2まいで てん ぜんぶ 2ばい！' }),
      head: 'おくりものを ひとつ！',
      next: toKing ? 'つぎは おうさまじま！' : next === null ? 'つぎは しまを えらぶよ' : `つぎの めあて ${goalText(this.goalAt(this.plan.force as TwistId | null))}`,
    });
    this.prepare(next);
  }
  /** Goal of the island that comes now, if it had this twist. */
  private goalAt(twist: TwistId | null): number {
    const { S } = this;
    return Math.round(((S.cfg ?? CFG).goals[S.island]! * (twist && S.island ? TWISTS[twist].goal[S.island - 1]! : 1)) / 100) * 100;
  }
  /** The island that was just cleared, when a screen over it opens without the show before it. */
  private stand(): void {
    const { view, ui, S } = this, isl = S.isl;
    view.setTheme(this.themeOf(isl.twist?.id ?? null, Math.max(0, S.island - 1)), true);
    view.setTwist(isl.twist, isl.board.flatMap((v, i) => (v === ROCK ? [i] : [])));
    this.takeFlowers(isl);
    ui.setIsland({ goal: isl.goal, star: isl.star, king: false, starVal: this.starVal });
    ui.setShelf(this.team, S.island);
    ui.setTotals({ bank: isl.bank, sum: bloomOf(isl.petals) }, true);
  }
  private takeGift(i: number): boolean {
    const { S, view, ui } = this;
    if (this.phase !== 'gift' || S.phase !== 'gift') return false;
    const id = S.offer[i];
    const cmd: Command = { type: 'gift', i };
    if (!id || !this.run.cmd(cmd)) return false;
    this.cmds.push(cmd);
    this.hooks.save(this.plan, this.progress());
    this.hooks.gift(id);
    this.port.sfx('gift');
    this.phase = 'show';
    const before = teamMult(Object.fromEntries(Object.entries(S.gifts).map(([k, n]) => [k, k === id ? n - 1 : n]))), after = teamMult(S.gifts);
    this.team = [...S.order];
    if (after > before) this.hooks.learn('pair');
    const toMap = (S.phase as string) === 'map';
    view.later(0.32, () => {
      ui.hideGifts();
      ui.setShelf(this.team, S.island);
      this.work(id);
      if (after > before) {
        ui.shout(`${SPECIES[teamIdOf(id)]!.name} ペア！ ×${after}`, { size: 38, tone: 'gold', life: 0.95 });
        this.port.sfx('goal');
      }
      if (!toMap) this.depart();
    });
    if (toMap) view.later(after > before ? 1.2 : 0.6, () => this.showMap(false));
    else view.later(0.5, () => this.enterIsland(false));
    return true;
  }
  private depart(): void {
    for (let c = 0; c < N; c++) this.view.launch(c, 0.3);
    this.ui.hidePetals();
    this.view.later(0.18, () => this.port.sfx('travel'));
  }

  // ---------------------------------------------------------------- the map

  private showMap(now: boolean): void {
    const { view, ui, S } = this;
    this.phase = 'map';
    this.rate = 1;
    if (now) this.stand();
    view.handOn = false;
    view.lift = Math.min(90, view.layout.H * 0.12);
    view.rays = 0.2;
    ui.clearWords();
    this.port.sfx('offer');
    ui.showMap(S.map!.map((o) => ({ theme: this.themeOf(o.twist, S.island), name: TWISTS[o.twist].name, words: TWISTS[o.twist].words, star: o.star, mine: lv(S.gifts, `pw${o.star}`) + lv(S.gifts, `mo${o.star}`) > 0, goal: this.goalAt(o.twist) })), this.starVal);
  }
  private takeIsle(i: number): boolean {
    const { S, view, ui } = this, pick = S.map?.[i], cmd: Command = { type: 'isle', i };
    if (this.phase !== 'map' || !pick || !this.run.cmd(cmd)) return false;
    this.cmds.push(cmd);
    this.hooks.save(this.plan, this.progress());
    this.phase = 'show';
    this.port.sfx('gift');
    ui.pickIsle(i);
    view.later(0.1, () => view.prepare(this.themeOf(pick.twist, S.island)));
    view.later(0.4, () => {
      ui.hideMap();
      this.depart();
    });
    view.later(0.6, () => this.enterIsland(false));
    return true;
  }

  // ---------------------------------------------------------------- the King

  private playKing(v: number, cell: number, ev: readonly GameEvent[]): void {
    const { view, ui, port, S } = this, L = view.layout;
    view.handOn = false;
    view.rays = 1;
    this.grand = true;
    this.heat(true);
    const t = ev.find((e) => e.t === 'throw') as Of<'throw'>, k = ev.find((e) => e.t === 'king') as Of<'king'>;
    const waves = ev.filter((e): e is Of<'wave'> => e.t === 'wave'), all = this.share(ev), mult = (ev.find((e) => e.t === 'result') as Of<'result'>).mult;
    ui.shout('いっけえー！', { size: 38, tone: 'white', life: 0.8 });
    ui.setBig(S.banks, 'みんなの てん', true);
    view.throwKing(v, cell, () => {
      const c = { x: clamp(L.cells[cell]!.x, -1.3, 1.3), z: L.cells[cell]!.z };
      view.setLight(KING_THEME);
      view.launch(cell, 1);
      view.standKing(v, cell);
      view.thump(c.x, c.z, 3.2);
      ui.flashNow(0.3);
      view.kick(1.4, 0.07);
      port.hitStop(90);
      port.sfx('slam');
      for (let i = 0; i < 4; i++) view.rings.wave(c.x, c.z, 3.6 + i * 1.1, i % 2 ? '#fff36b' : '#ffffff', 0.7, i * 0.08);
      view.parts.burst('puff', c.x, 0.2, c.z, { n: 34, speed: 6, up: 2, size: 0.9, life: 0.6, gravity: 1, colors: ['#ffffff', '#fff6c8'] });
      view.parts.burst('confetti', c.x, 1, c.z, { n: 90, speed: 6, up: 10, size: 0.22, life: 1.7 });
      view.parts.burst('star', c.x, 1.4, c.z, { n: 30, speed: 5, up: 8, size: 0.55, colors: ['#fff36b', '#ffffff'], life: 1 });
      ui.shout('どっかーん！！', { size: 54, tone: 'hot', life: 0.85 });
      for (const i of (S.isl.small ? KING_SMALL : KING_AREA)[cell]!) {
        const e = view.board[i];
        if (e) view.roll(i, v, c.x, c.z, Math.hypot(e.x - c.x, e.z - c.z) * 0.11);
      }
      this.bank = 0;
      let d = 0.72;
      // after a lost island the waves come close together: the whole show takes about 4 s
      const most = S.lost ? 1.5 / Math.max(1, waves.length) : 9;
      const board = t.after.slice();
      for (const w of waves) {
        view.later(d, () => {
          this.kingWave(w, S.gifts, all * mult, { thrownCell: cell, board, petals: this.petals, buds: S.isl.buds }, S.banks);
          view.thumpKing();
        });
        d += Math.min(most, Math.max(0.44, 0.7 - w.k * 0.05));
      }
      view.later(d + 0.2, () => this.finale(v, k));
    });
  }
  private kingWave(w: Wave, gifts: Gifts, all: number, o: { thrownCell: number; board: readonly number[]; petals: readonly number[]; buds: readonly number[] }, banks: number): void {
    const { view, ui, port } = this;
    for (const p of w.popped) view.swell(p.i, p.v);
    beforePop(view, w, gifts);
    view.later(0.17, () => {
      for (const p of w.popped) {
        this.burst(p.i, p.v, 2);
        view.mini(p.v, view.layout.cells[p.i]!.x, view.layout.cells[p.i]!.z, 1, 1.3);
      }
      withPop(view, w, gifts, { board: o.board, thrown: o.thrownCell, at: { x: view.king!.x, z: view.king!.z } });
      port.sfx('pop', { step: Math.min(14, w.k + 1) });
      port.sfx('boom', { gain: 0.8 });
      view.kick(0.5, 0.03);
      this.bank += Math.round(w.chips * all);
      ui.setBig(banks + this.bank, 'みんなの てん');
      ui.shout(w.k > 1 ? `${w.k} れんさ！` : 'ころりーん！', { size: 40 + w.k * 4, tone: 'gold', life: 0.65 });
      this.feed(w.petalUp, 0, 0, gifts);
      workingIn(w, gifts, o).forEach((id, i) => view.later(i * 0.07, () => this.work(id)));
      const c = view.king!;
      w.bumped.forEach((b, i) => view.roll(b.i, b.to, c.x, c.z, 0.02 + (i % 7) * 0.012));
    });
  }
  private toEnd(): void {
    const l = this.S.lost;
    this.showEnd(l ? l.island + 1 : CFG.islands, l ? l.short : 0, l ? l.total / l.goal : 1);
  }
  /** The best of all own runs, won or lost: one more salvo and a word of its own. Takes 1.5 s. */
  private salvo(at: number): void {
    const { view, ui, port } = this;
    view.later(at, () => {
      ui.shout('じこ しんきろく！！', { size: 46, tone: 'gold', life: 1.4, tilt: -4 });
      port.sfx('clear');
      ui.flashNow(0.35);
      view.kick(0.8, 0.05);
      view.thumpKing();
      view.parts.rain(140, 3.8, 10, 5);
    });
    for (let i = 0; i < 6; i++) view.later(at + 0.12 + i * 0.16, () => {
      const x = (i % 2 ? 1 : -1) * (2.6 - i * 0.35), z = -1.6 + (i % 3) * 0.9;
      view.parts.burst('star', x, 2.8, z, { n: 26, speed: 6, up: 5, size: 0.5, life: 1, gravity: 4, colors: ['#fff36b', '#ffd21f', '#ffffff'] });
      view.parts.burst('confetti', x, 2.8, z, { n: 24, speed: 5, up: 5, size: 0.2, life: 1.2 });
      port.sfx('firework', { step: 6 + i, gain: 0.8 });
    });
  }
  /** A lost run: the King still made everybody jump, but the show is short and kind. */
  private farewell(): void {
    const { view, ui, port } = this;
    ui.setBig(this.S.score, 'みんなの てん');
    ui.shout('よく がんばったね！', { y: this.ui.safe + 190, size: 40, tone: 'gold', life: 1.3 });
    port.sfx('goal');
    view.thumpKing();
    view.feel(JOY, 6);
    ui.flashNow(0.2);
    view.parts.rain(90, 3.4, 8, 4);
    for (const [n, f] of view.flowers.entries()) {
      f.joy = 1.6;
      view.petalsUp(n, 8);
    }
    for (let i = 0; i < 3; i++) view.later(0.1 + i * 0.2, () => {
      view.parts.burst('star', (i - 1) * 2, 2.5, -1, { n: 18, speed: 5, up: 4, size: 0.42, life: 0.9, gravity: 4 });
      port.sfx('firework', { step: i, gain: 0.6 });
    });
    const top = this.outcome!.top;
    if (top) this.salvo(1.1);
    view.later(top ? 2.6 : 1.2, () => this.toEnd());
  }
  /** Everything the run built, one factor after the other, with the real numbers of the core. */
  private finale(v: number, k: Of<'king'>): void {
    const { view, ui, port } = this, y = this.ui.safe + 190;
    if (this.S.lost) return this.farewell();
    ui.setBig(k.base, 'みんなの てん');
    view.rays = 1;
    const beat = (at: number, n: number, line: string, word: string, size: number, step: number): void => {
      view.later(at, () => {
        ui.setBig(n, line);
        ui.shout(word, { y, size, tone: 'hot', life: 0.9, tilt: -6 });
        port.sfx('step', { step });
        port.sfx('boom');
        view.thumpKing();
        view.kick(0.7, 0.04);
        ui.flashNow(0.2);
      });
    };
    for (const [n, f] of view.flowers.entries()) view.later(0.1 + n * 0.1, () => {
      f.joy = 1.6;
      view.petalsUp(n, 8);
    });
    beat(0.35, k.base * k.bloom, 'いちばんの はなを かけて', `はな ×${k.bloom}`, 58, 8);
    let n = 0;
    view.later(0.9, () => {
      // the whole sky fills the island with one kind
      for (let i = 0; i < N; i++) {
        const c = view.layout.cells[i]!, king = view.king!;
        if (this.S.isl.board[i] === FLOWER || Math.hypot(c.x - king.x, (c.z - king.z) * 0.8) < 1.3) continue;
        const e = view.board[i];
        if (e) view.roll(i, v, king.x, king.z, 0.02 * (n % 10));
        else view.put(i, v, n++ * 0.018, 7);
      }
      port.sfx('refill');
      ui.shout('みんな あつまれー！', { size: 32, tone: 'white', life: 0.9 });
    });
    beat(1.75, k.total, 'おうかんを かけて', `おうかん ×${k.mult}`, 58, 12);
    // the islands of the run are added, so the last number up here is the one on the card
    const more = this.S.score - k.total, at = more > 0 ? 2.9 : 2.3;
    if (more > 0) beat(2.3, this.S.score, 'しまの てんも！', `+${short(more)}`, 54, 14);
    view.later(at, () => {
      for (let i = 0; i < N; i++) {
        const e = view.board[i];
        if (!e) continue;
        this.burst(i, e.v, 1);
        view.mini(-1, e.x, e.z, this.S.isl.small ? 2 : 4, 1.3, true);
      }
      ui.flashNow(0.4);
      view.kick(1.3, 0.08);
      view.thump(view.king!.x, view.king!.z, 3.5);
      view.parts.rain(220, 3.8, 10, 5);
      port.sfx('slam');
      port.sfx('finale');
      ui.shout('だい ばくはつ！', { size: 50, tone: 'hot', life: 1.6 });
      for (let i = 0; i < 8; i++) {
        const x = Math.sin(i * 2.4) * 2.5, z = Math.cos(i * 1.7) * 2.6;
        view.later(0.1 + i * 0.2, () => {
          view.parts.burst('star', x, 2.5, z, { n: 22, speed: 5, up: 4, size: 0.45, life: 1, gravity: 4 });
          view.parts.burst('spark', x, 2.5, z, { n: 12, speed: 4, up: 3, size: 0.7, life: 0.7, gravity: 3, colors: ['#ffffff', '#fff36b'] });
          port.sfx('firework', { step: i, gain: 0.7 });
        });
      }
    });
    const top = this.outcome!.top;
    if (top) this.salvo(at + 1.7);
    view.later(at + (top ? 3.2 : 1.9), () => this.toEnd());
  }

  // ---------------------------------------------------------------- the end

  private showEnd(island: number, lack: number, share: number): void {
    const { view, ui, S, port } = this, o = this.results!, out = this.outcome!;
    this.phase = 'over';
    this.grand = false;
    this.rate = 1;
    this.rolling = false;
    view.handOn = false;
    view.kingHome = true;
    ui.showHud(false);
    ui.clearWords();
    ui.showResult({ win: o.win, score: S.score, cleared: S.cleared, team: this.team, island, short: lack, share, day: this.plan.day, out });
    // the King stands in the middle of what the card leaves free
    const L = view.layout, y = L.screenOf(0, 0.9, 0.4).y + L.liftNow;
    const pill = out.items.length ? 46 : 0;
    view.lift = clamp(y - (L.safeTop + 74 + ui.sheetTop - pill) / 2 + 4, 0, L.H * 0.4);
    port.track('menu');
    this.heat(false);
    port.sfx(o.win || out.isBest ? 'result' : 'offer');
    const news = [...(out.leader ? [`あたらしい リーダー！ ${SPECIES[LEADERS[out.leader]!.sp]!.name}`] : []), ...(out.flag ? [`あたらしい はた！ ${out.flag}`] : [])];
    news.forEach((text, i) => view.later(0.7 + i * 1.5, () => {
      ui.shout(text, { size: 25, tone: 'gold', life: 1.4, y: L.safeTop + 84 });
      port.sfx('clear');
      view.parts.rain(60, 3.4, 8, 4);
    }));
    this.onAgain = () => this.start(this.hooks.again(this.plan));
  }

  // ---------------------------------------------------------------- every frame

  /** The preview is the core's own simulation, so what it shows is what will happen. */
  private preview(): void {
    const { view, ui, S, aim } = this;
    const key = aim ? `${aim.slot}/${aim.cell}/${this.rolling}/${this.stamp}` : '';
    if (key === this.aimKey) return;
    this.aimKey = key;
    if (!aim) {
      view.aim = null;
      ui.setGuess(null);
      return;
    }
    const isl = S.isl, king = isl.king, v = king ? S.kingV! : S.hand[aim.slot]!;
    if (this.rolling) {
      view.aim = { cell: aim.cell, v, king, known: false, pops: new Set(), next: [], petals: [], moves: [], bounced: [] };
      ui.setGuess(null);
      return;
    }
    const r = simulate(isl, aim.cell, v, king, contextOf(S));
    const pops = new Set(r.waves[0]?.popped.map((p) => p.i) ?? []);
    // who is turned twice (by the die and by a mushroom) shows only who it will be in the end
    const next = [...new Map(r.bumped.map((b) => [b.i, b])).values()];
    view.aim = { cell: aim.cell, v, king, known: true, pops, next, petals: r.petals, moves: r.move?.cells ?? [], bounced: r.bounced };
    const more = bloomOf(r.petals) - bloomOf(isl.petals), n = r.waves.length;
    if (king) ui.setGuess(null, `${n > 1 ? `${n}れんさ ` : ''}てん +${full(r.chips)}`);
    else ui.setGuess({ bank: isl.bank + r.chips, sum: bloomOf(r.petals) }, r.pops ? `${n > 1 ? `${n}れんさ ` : ''}てん +${full(r.chips)}${more ? ` <em>✿</em>+${more}` : ''}` : 'おはなに おみず <em>✿</em>+1');
    this.port.sfx(pops.size ? 'aimhit' : 'aim', { step: Math.min(12, pops.size) });
  }

  advance(dt: number): void {
    const scaled = dt * this.rate, { view, ui } = this;
    this.clock += dt;
    if (this.hot && this.phase === 'play' && this.clock >= this.hotUntil) this.warm();
    this.countChains();
    this.preview();
    view.advance(scaled);
    ui.update(dt * Math.min(2.5, this.rate));
  }
  /** Labels that stand on the island: placed when the camera of this frame is known. */
  place(): void {
    const { view, ui } = this;
    const shown = this.phase === 'play' || (this.phase === 'show' && !ui.giftsOpen);
    for (const [n, f] of view.flowers.entries()) {
      const p = view.flowerAt(n), up = view.aim?.known ? Math.max(0, (view.aim.petals[n] ?? 0) - f.petals) : 0;
      ui.setPetal(n, p.x, p.y, f.petals, { up, open: f.open, show: shown && !this.S.isl.king });
    }
    ui.hidePetals(view.flowers.length);
    ui.frame(performance.now());
  }

  /** The very next picture is due (a held-back `finish` counts as unfinished business). */
  get busy(): boolean {
    return this.rolling || this.phase === 'show';
  }
  snapshot(): Record<string, unknown> {
    const S = this.S, isl = S.isl;
    return {
      twist: isl.twist, leader: S.leader ?? null, stake: S.stake ?? 0, map: S.map ?? [], plan: this.plan, gold: [...this.view.gold], theme: this.view.themeId,
      phase: this.phase, corePhase: S.phase, rolling: this.rolling, ready: this.ready, rate: this.rate, seed: this.seed, island: S.island, hearts: S.hearts,
      board: isl.board.slice(), hand: S.hand.slice(), kingV: S.kingV ?? null, petals: isl.petals.slice(), buds: isl.buds.slice(), star: isl.star, bank: isl.bank, goal: isl.goal,
      king: this.view.kingFace(), reached: isl.bank * bloomOf(isl.petals), throwsLeft: isl.throwsLeft, offer: S.offer.slice(), gifts: { ...S.gifts }, order: S.order.slice(), score: S.score, over: S.over, win: S.win,
      aim: this.aim, lit: this.view.lit.slice(), strong: this.view.strong.slice(), faint: this.view.faint.slice(), hot: this.hot, stars: this.stars, shown: this.view.board.map((e, i) => (e ? (e.act?.type === 'roll' ? e.act.to : e.v) : isl.board[i]! < EMPTY ? isl.board[i]! : EMPTY)), cmds: this.cmds.length,
    };
  }
}
