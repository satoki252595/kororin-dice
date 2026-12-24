/** Wires the shell, the rules, the stage and the screens together. */
import manifest from '../audio/manifest.json';
import { Portraits, type FilmSource } from '../art/portraits';
import { bootGame, GAME, isDebug, type App, type AudioManifest, type Booted, type FrameInfo, type Game, type GameRect, type PointerHandlers } from '../shell';
import { botMove } from '../sim/bots';
import { CFG, GIFTS, LEADERS, rng, STAKES, TWISTS } from '../sim/core';
import { Book, type Tab, whoFirst } from './book';
import { Director } from './director';
import { GiftArt } from './giftart';
import { full, giftText, spoken } from './gifts';
import { Home, type Start } from './home';
import { Pics } from './pics';
import { type Daily, dailyOf, finishLand, finishRun, freshSave, leaderName, migrations, plainPlan, type Progress, repair, type RunPlan, type SaveData, seasonOf, unlock } from './progress';
import { stars } from './dom';
import { Share } from './share';
import { CAST_PX, KING_PX, type Raw, type Shot } from './shot';
import { type ResultCard, Ui } from './ui';
import { View } from './view';

const MENU = 'menu';
const tracks = manifest.tracks as Record<string, unknown>;
const sounds = manifest.sfx as Record<string, unknown>;

/** The die floats this far above the finger, px. */
const ABOVE = 56;

/** ?dbg=1&day=2026-12-24: another day for the island of the day and the season. */
function today(): Date {
  const s = isDebug() ? new URLSearchParams(location.search).get('day') : null, d = s ? new Date(`${s}T12:00:00`) : null;
  return d && Number.isFinite(d.getTime()) ? d : new Date();
}
/** ?dbg=1&film=0|1|2: where the gift cards take their pictures from, to compare on a phone. */
function filmSource(): FilmSource {
  const n = isDebug() ? new URLSearchParams(location.search).get('film') : null;
  return n === '0' ? 0 : n === '2' ? 2 : 1;
}

class Kororin implements Game {
  private readonly app: App<SaveData>;
  private readonly view: View;
  private readonly art: GiftArt;
  private readonly ui: Ui;
  readonly show: Director;
  /** What the button on the title asked for; the tap goes on to the start gate. */
  wanted: Start = 'resume';
  readonly pics: Pics;
  private readonly share: Share;
  private home: Home | null = null;
  private book: Book | null = null;
  /** The saved run was made by older rules: the player is told that there is a new island. */
  private dropped = false;
  private simT = 0;
  private drawnT = 0;
  private titleT = 0;
  private hold: 'tray' | 'garden' | null = null;
  private sticky = false;
  private bot: { name: string; wait: number; m: number; r: () => number } | null = null;

  constructor(app: App<SaveData>) {
    this.app = app;
    this.dropped = repair(app.save.data);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.view = new View(app.viewport.canvas, app.repaints, filmSource());
    this.art = new GiftArt(this.view.portraits);
    this.pics = new Pics(this.view);
    this.share = new Share(app.viewport.root, () => this.ui.shareReady());
    this.ui = new Ui(app.viewport.root, this.art, this.pics, {
      pick: (i) => void this.show.act({ type: 'gift', i }),
      isle: (i) => void this.show.act({ type: 'isle', i }),
      home: () => this.goHome(),
      share: () => this.share.open(),
      resultShown: (o) => this.photo(o),
      again: () => void this.show.act({ type: 'again' }),
      openPause: () => app.pause(),
    });
    const setCalm = (): void => {
      this.view.calm = this.ui.calm = calm.matches;
      this.view.parts.density = calm.matches ? 0.4 : 1;
    };
    calm.addEventListener('change', setCalm);
    setCalm();
    const missing = new Set<string>();
    this.show = new Director(
      this.view,
      this.ui,
      {
        sfx: (name, o = {}) => {
          // higher than this a chain only gets thin
          if (name in sounds) app.audio.sfx.play(name, o.step === undefined ? o : { ...o, step: Math.min(7, o.step) });
          else missing.add(name);
        },
        track: (id) => {
          if (id in tracks) app.audio.music.play(id);
        },
        heat: (x) => app.audio.music.setIntensity(x, x ? {} : { fadeS: 1.6 }),
        hitStop: (ms) => {
          if (!this.view.calm) app.loop.hitStop(ms);
        },
      },
      {
        save: (plan, run) => {
          app.save.data[plan.mode === 'day' ? 'dayRun' : 'run'] = run;
          app.save.write();
        },
        count: (plan, t) => {
          const d = app.save.data;
          t.pops.forEach((n, v) => (d.pops[v]! += n));
          t.chain.forEach((k, v) => (d.chain[v] = Math.max(d.chain[v]!, k)));
          if (t.gold) d.gold++;
          if (t.isle) finishLand(d, plan, t.isle.theme, t.isle.score);
        },
        finished: (plan, o) => {
          const out = finishRun(app.save.data, plan, o);
          app.save.write();
          app.telemetry.push({ t: 'over', ...plan, ...o, team: this.show.S.order });
          return out;
        },
        mapComes: () => void setTimeout(() => void this.pics.prepare('lands'), 2500),
        again: (plan) => {
          app.save.data.runs++;
          return plan.mode === 'day' ? this.daily().plan : this.newPlan();
        },
        offered: (ids) => {
          const { seen } = app.save.data;
          for (const id of ids) if (!seen.includes(id)) seen.push(id);
        },
        gift: (id) => {
          const { taken } = app.save.data;
          if (!taken.includes(id)) taken.push(id);
        },
        knows: (id) => app.save.data.told.includes(id),
        learn: (id) => {
          if (app.save.data.told.includes(id)) return;
          app.save.data.told.push(id);
          app.save.write();
        },
      },
    );
    this.show.season = seasonOf(today());
    this.view.wardrobe.on = app.save.data.wear;
    this.view.setTheme(this.show.season, true);
    this.view.reset(1);
    // a very first run always begins on the meadow: built while the title is looked at
    if (!app.save.data.done && this.show.season) this.view.prepare(0);
    this.applySound();
  }

  // ---------------------------------------------------------------- which run comes next

  daily(): Daily {
    return dailyOf(today());
  }
  /** A run of one's own: until one is finished it has no twist, no leader and a low first goal. */
  private newPlan(): RunPlan {
    const d = this.app.save.data, plan = plainPlan(this.newSeed());
    return d.done === 0 ? { ...plan, first: true } : { ...plan, map: true, leader: d.leader || null, stake: d.flag };
  }
  private play(how: Start): void {
    const { save, audio } = this.app, d = save.data, old: Progress | null = how === 'day' ? d.dayRun : how === 'resume' ? d.run : null;
    if (!old) d.runs++;
    const plan = (): RunPlan => (how === 'day' ? this.daily().plan : this.newPlan());
    this.show.teach = d.runs <= 1;
    this.closeHome();
    try {
      this.show.start(old ?? plan(), old?.cmds ?? []);
    } catch {
      // a saved run that cannot be played again: a new one instead of a dead page
      this.dropped = true;
      this.show.start(plan());
    }
    if (this.dropped) this.view.later(0.1, () => this.ui.shout('あたらしい しまに なったよ', { size: 30, tone: 'gold', life: 1.3 }));
    this.dropped = false;
    save.write();
    if ('start' in sounds) audio.sfx.play('start');
  }

  // ---------------------------------------------------------------- home, picture book, share picture

  /** The panel of the home; null for somebody who has not finished a run yet. */
  makeHome(): Home | null {
    const { save } = this.app, { data } = save;
    if (!data.done) return null;
    this.earn();
    // while the page loads nobody waits for a frame, and the title comes up complete
    if (!this.app.started) this.pics.now('faces');
    this.home = new Home({
      save: data, pics: this.pics, today: () => this.daily(), write: () => void save.write(), book: () => this.openBook(),
      play: (how) => {
        this.wanted = how;
        if (this.app.started) this.play(how); // else the tap goes on to the start gate
      },
    });
    const box = document.createElement('div');
    box.append(logo());
    this.home.el.prepend(box.firstChild!);
    this.app.viewport.root.classList.add('k-home-on');
    void this.foresee(this.home);
    queueMicrotask(() => {
      this.home?.el.parentElement?.classList.add('k-athome');
      this.fitHome();
    });
    return this.home;
  }
  /** What a tap on the home may open: the pictures of the book, one sheet after the other. */
  private async foresee(home: Home): Promise<void> {
    const { pics, app } = this;
    for (const step of [() => pics.prepare('faces'), () => pics.prepare('items', whoFirst(app.save.data.wear)), () => pics.prepare('lands')]) {
      await step();
      if (this.home !== home) return;
    }
  }
  /** The cast of the title stands between the logo and the panel. */
  private fitHome(): void {
    const L = this.view.layout, p = this.home?.panel, from = p?.offsetTop ? L.safeTop + 12 + Math.min(L.W, L.H * 0.52) * 0.25 : 0, to = p?.offsetTop ? p.offsetTop - 14 : 0;
    if (from === L.homeFrom && to === L.homeTo) return;
    L.homeFrom = from;
    L.homeTo = to;
    this.view.resize(this.app.viewport.rect());
  }
  private closeHome(): void {
    this.home?.el.remove();
    this.home = null;
    this.app.viewport.root.classList.remove('k-home-on');
  }
  goHome(): void {
    if (this.show.phase === 'title') return;
    this.letGo();
    this.bot = null;
    this.show.leave();
    this.app.save.write();
    const h = this.makeHome();
    if (h) {
      this.app.viewport.root.append(h.el);
      this.newScreen();
    } else this.play('new'); // nothing to choose yet
  }
  /** What was earned in a run that is not over, or by an older version, is owned before anybody looks. */
  private earn(): void {
    const { save } = this.app;
    if (unlock(save.data).length) save.write();
  }
  openBook(tab: Tab = 'wear'): void {
    const { save } = this.app;
    this.earn();
    this.book?.el.remove();
    this.book = new Book({
      save: save.data, pics: this.pics, icon: (id) => this.art.icon(id),
      dressed: () => {
        this.view.wardrobe.on = save.data.wear;
        save.write();
      },
      closed: () => {
        this.book = null;
        save.write();
        this.home?.dressed();
        this.newScreen();
      },
    }, tab);
    this.app.viewport.root.append(this.book.el);
    this.newScreen();
  }
  /** Shown now, and not a redraw of the same. */
  newScreen = (): void => this.ui.newScreen();
  onResume = this.newScreen;
  private shot(o: ResultCard): Shot {
    const { plan, S } = this.show, first = this.view.king?.v ?? S.isl.star;
    const lead = plan.leader ? leaderName(plan.leader) : null;
    return { title: GAME.title, line: plan.day ? `${Number(plan.day.slice(5, 7))}がつ ${Number(plan.day.slice(8))}にちの しま` : plan.stake ? `はた ${plan.stake}の しま` : 'わたしの しま', score: spoken(o.score), stars: stars(o.cleared), king: Math.max(0, first), leader: lead };
  }
  private photo(o: ResultCard): void {
    this.share.clear();
    // the card has come up; the two sheets are taken in two frames, and the rest is done beside the page
    const shot = this.shot(o);
    let king: Promise<Raw>;
    this.view.later(0.4, () => (king = this.kingHead(shot.king)));
    this.view.later(0.5, () => this.share.prepare(shot, king, this.castHeads(shot.king)));
    // then what the next tap needs: the island of the next run and the faces of the home
    this.view.later(1.3, () => this.view.prepare(this.show.season));
    this.view.later(1.6, () => void this.pics.prepare('faces'));
  }
  private kingHead(v: number): Promise<Raw> {
    return this.view.headsLater([{ v, crown: true }], 1, KING_PX);
  }
  private castHeads(king: number): Promise<Raw> {
    return this.view.headsLater([0, 1, 2, 3, 4, 5].filter((v) => v !== king).map((v) => ({ v })), 5, CAST_PX);
  }
  private newSeed(): number {
    return (Date.now() % 1_000_000) + 1; // outside the sim the clock may be used
  }
  private applySound(): void {
    const { audio, save } = this.app;
    audio.setMusicMuted(!save.data.music);
    audio.setSfxMuted(!save.data.effects);
  }

  start(seed: number, _stage: number): void {
    this.simT = this.drawnT = 0;
    this.bot = null;
    this.letGo();
    this.show.teach = false; // only the very first run, from the title, shows how
    this.closeHome();
    this.show.start(plainPlan(seed));
    this.view.calmSky();
  }
  /** A shortcut for testers: a run that already stands on island `n` (6 = the King). */
  jump(n: number, plan: RunPlan = plainPlan(this.show.seed)): void {
    const { show } = this, r = rng(5);
    for (let seed = plan.seed; seed < plan.seed + 400; seed++) {
      show.start({ ...plan, seed });
      for (let m = 0; show.S.island < n - 1 && !show.S.over && m < 80; m++) {
        const c = botMove('plan:match', show.S, r, m);
        if (c) show.run.cmd(c);
      }
      if (!show.S.over && show.S.phase === 'gift') show.run.cmd({ type: 'gift', i: 0 });
      if (!show.S.over && (show.S.phase as string) === 'map') show.run.cmd({ type: 'isle', i: 0 });
      if (!show.S.over && show.S.island === n - 1) break;
    }
    show.adopt();
  }
  iconOf(id: string): string {
    return this.art.icon(id);
  }
  orderStrip(): string {
    return this.ui.order();
  }
  /** The same kind of run from its beginning. */
  restart(): void {
    const { plan } = this.show;
    this.letGo();
    this.app.save.data.runs++;
    this.show.teach = false;
    this.show.start(plan.mode === 'day' ? this.daily().plan : this.newPlan());
  }
  /** Twist, leader and flag of this run in words, for the pause. */
  rules(): string[] {
    const { S, plan } = this.show, t = S.isl.twist;
    const own = [...(t ? [TWISTS[t.id].words] : []), ...(plan.leader ? [`${leaderName(plan.leader)}：${LEADERS[plan.leader]!.words}`] : []), ...(plan.stake ? [`はた ${plan.stake}：${STAKES[plan.stake - 1]!.words}`] : [])];
    const last = (S.cfg ?? CFG).last ?? 1;
    // in every run; it stands where there is room for it
    return own.length < 3 && last > 1 ? [...own, `さいごの なげは てん ${last}ばい`] : own;
  }
  seed = (): number => this.show.seed;
  stage = (): number => this.show.S.island + 1;

  state(): unknown {
    return { ...this.show.snapshot(), ui: this.ui.values, films: this.view.portraits.source, draw: this.view.stats, best: this.app.save.data.best };
  }
  act(cmd: unknown): unknown {
    return this.show.act(cmd);
  }

  readonly debug: Record<string, unknown> = {
    cellAt: (i: number) => {
      const c = this.view.layout.cells[i]!;
      return this.view.layout.screenOf(c.x, 0.45, c.z);
    },
    handAt: (slot: number) => this.view.layout.hand(slot),
    /** Go straight to island 1..5, or 6 for the King. */
    jump: (n: number, o: Partial<RunPlan> = {}) => this.jump(n, { ...plainPlan(o.seed ?? this.show.seed), ...o }),
    /** Any kind of run: leader, stake, map, force, first, mode. */
    play: (o: Partial<RunPlan>) => {
      this.simT = this.drawnT = 0;
      this.bot = null;
      this.closeHome();
      this.show.teach = false;
      this.show.start({ ...plainPlan(o.seed ?? 5), ...o });
      this.view.calmSky();
    },
    home: () => this.goHome(),
    /** Make this die of the hand a golden one (pictures only). */
    gild: (slot: number) => (this.view.gold[slot] = true),
    book: (tab?: Tab) => this.openBook(tab),
    save: () => this.app.save.data,
    /** Change the save, e.g. to look at the home of somebody who has played a lot. */
    edit: (o: Partial<SaveData>) => {
      Object.assign(this.app.save.data, o);
      this.view.wardrobe.on = this.app.save.data.wear;
      this.app.save.write();
    },
    photo: (o: Partial<Shot> = {}) => {
      const shot: Shot = { title: GAME.title, line: 'わたしの しま', score: spoken(252_870_000), stars: stars(5), king: 1, leader: 'うさ', ...o };
      return this.share.picture(shot, this.kingHead(shot.king), this.castHeads(shot.king));
    },
    sharing: () => this.share.ready,
    /** What stands on a cell in the picture. */
    ent: (cell: number) => structuredClone({ v: this.view.board[cell]?.v, act: this.view.board[cell]?.act?.type }),
    bot: (name: string | null = 'human:match') => {
      this.bot = name ? { name, wait: 0.4, m: 0, r: rng(this.show.seed + 99) } : null;
      return name;
    },
    /** The cast as one big picture, for the icons (tools/release/icon-art.mjs). */
    cast: () => new Portraits(this.view.renderer, this.app.repaints, 512).canvas.toDataURL(),
    /** The command a bot would give now, without giving it. */
    advise: (name = 'human:match') => botMove(name, this.show.S, rng(this.show.S.throwsUsed + 7), this.show.S.throwsUsed),
    gifts: () => GIFTS.map((g) => ({ id: g.id, text: giftText(g.id), icon: this.art.icon(g.id) })),
    /** What the die in the hand would set in motion on this cell (for choosing pictures). */
    simulate: (cell: number) => this.show.look(cell),
    /** Show these three gifts on the gift screen (pictures only). */
    offer: (ids: string[]) => this.show.fakeOffer(ids),
    grant: (ids: string[]) => this.show.grant(ids),
    result: (o: Parameters<Ui['showResult']>[0]) => this.ui.showResult(o),
    /** The very first run with its lessons, on a chosen seed. */
    lesson: (seed = 5) => {
      this.start(seed, 1);
      this.show.teach = true;
      this.show.start({ ...plainPlan(seed), first: true });
    },
    miss: (o: Parameters<Ui['showMiss']>[0]) => this.ui.showMiss(o),
  };

  onStart(): void {
    this.simT = this.drawnT = 0;
    this.play(this.wanted);
  }
  onPause(): void {
    this.letGo();
  }
  isSafe(): boolean {
    return this.show.phase === 'over' || this.show.phase === 'title';
  }

  // ---------------------------------------------------------------- touch

  private inTray(y: number): boolean {
    const L = this.view.layout;
    return y > L.H - L.bottom - 6;
  }
  private slotAt(x: number): number {
    const L = this.view.layout;
    let best = 0;
    for (let s = 1; s < 3; s++) if (Math.abs(L.hand(s).x - x) < Math.abs(L.hand(best).x - x)) best = s;
    return best;
  }
  private letGo(): void {
    this.hold = null;
    this.sticky = false;
    this.show.setAim(null);
  }
  /** In the garden the die floats above the finger, less and less towards the last row. */
  private above(y: number): number {
    const L = this.view.layout, last = L.screenOf(0, 0.45, 3 * L.dz).y;
    return ABOVE * Math.max(0, Math.min(1, (last - y) / 120));
  }
  private aimAt(x: number, y: number): void {
    const { view, show } = this;
    const cell = view.layout.cellAt(x, y, show.aim?.cell ?? -1);
    show.setAim(cell < 0 ? null : { slot: show.slot, cell });
  }
  readonly pointer: PointerHandlers = {
    down: (p) => {
      if (this.show.phase !== 'play') return;
      if (this.inTray(p.y)) {
        this.letGo();
        const s = this.slotAt(p.x);
        this.show.select(s);
        this.app.audio.sfx.play('pick' in sounds ? 'pick' : 'tap', { step: s });
      }
    },
    tap: (p) => {
      const { show, view } = this;
      if (show.hurry()) return;
      if (show.phase !== 'play' || this.inTray(p.y)) return;
      // tap the garden: the die waits over the cell; tap it again to let it fall
      const cell = view.layout.cellAt(p.x, p.y, show.aim?.cell ?? -1);
      if (this.sticky && show.aim && (cell === show.aim.cell || cell < 0)) {
        const aim = show.aim;
        this.letGo();
        if (cell >= 0) show.act({ type: 'throw', ...aim });
      } else {
        this.sticky = cell >= 0;
        show.setAim(cell < 0 ? null : { slot: show.slot, cell });
      }
    },
    dragStart: (_p, start) => {
      if (this.show.phase !== 'play') return;
      this.sticky = false;
      this.hold = this.inTray(start.y) ? 'tray' : 'garden';
    },
    dragMove: (p, start) => {
      if (!this.hold) return;
      const { view, show } = this;
      if (this.hold === 'garden') {
        if (this.inTray(p.y)) show.setAim(null);
        else this.aimAt(p.x, p.y - this.above(p.y));
        return;
      }
      if (p.y - start.y > -18) show.setAim(null);
      else this.aimAt(Math.max(20, Math.min(view.layout.W - 20, p.x)), p.y - ABOVE);
    },
    dragEnd: () => {
      const aim = this.show.aim, held = this.hold;
      this.letGo();
      if (held && aim) this.show.act({ type: 'throw', ...aim });
      else if (held) this.app.audio.sfx.play('cancel' in sounds ? 'cancel' : 'tap');
    },
    cancel: () => this.letGo(),
  };

  // ---------------------------------------------------------------- time

  update(dt: number): void {
    this.simT += dt;
    const b = this.bot, { show } = this;
    if (!b) return;
    b.wait -= dt;
    if (b.wait > 0) return;
    if (show.phase === 'miss' || show.phase === 'over') {
      show.act({ type: 'again' });
      b.wait = 1.4;
    } else if (show.phase === 'gift' || show.phase === 'map' || (show.ready && !show.rolling)) {
      const c = ['gift', 'map'].includes(show.S.phase) && show.phase !== show.S.phase ? null : botMove(b.name, show.S, b.r, b.m++);
      if (c?.type === 'throw') {
        if (!show.aim) {
          show.setAim({ slot: show.S.isl.king ? 1 : c.slot, cell: c.cell });
          this.pending = c;
          b.wait = 0.45;
          return;
        }
        show.act(this.pending ?? c);
        this.pending = null;
        b.wait = 0.5;
      } else if (c) {
        show.act(c);
        b.wait = 1.5;
      }
    } else b.wait = 0.1;
  }
  private pending: unknown = null;

  resize(rect: GameRect): void {
    this.view.resize(rect);
    const L = this.view.layout;
    this.ui.resize(L.W, L.H, L.safeTop, L.top);
    this.fitHome();
  }

  render(alpha: number, info: FrameInfo): void {
    // The picture moves in the same steps as the sim, but between two ticks as well.
    let owed: number;
    if (this.app.started) {
      const at = Math.max(0, this.simT - (1 - alpha) / 60);
      owed = at - this.drawnT;
      if (owed > 0) this.drawnT = at;
    } else {
      owed = Math.min(0.25, info.visualTime - this.titleT);
      this.titleT = info.visualTime;
    }
    while (owed > 1e-6) {
      this.show.advance(Math.min(owed, 1 / 60));
      owed -= 1 / 60;
    }
    this.view.draw();
    this.show.place();
  }
}

// ---------------------------------------------------------------- title and pause screens

const LOGO = ['#ff7fae', '#ff8d2e', '#ffd632', '#7ee04a', '#46b4ff', '#a672ff', '#ff7fae', '#ff8d2e'];
function logo(): HTMLElement {
  const box = document.createElement('div');
  box.className = 'k-logo';
  // two lines: the soft word first, then the loud one (split where the script changes)
  const cut = Math.max(1, GAME.title.search(/[ァ-ヶ]/)); // はなころ | ダイス
  let i = 0;
  for (const line of [GAME.title.slice(0, cut), GAME.title.slice(cut)]) {
    const row = document.createElement('div');
    for (const ch of line) {
      const s = document.createElement('span');
      s.textContent = ch;
      s.style.cssText = `--c:${LOGO[i % LOGO.length]};--i:${i};--r:${i % 2 ? 6 : -7}deg`;
      row.append(s);
      i++;
    }
    box.append(row);
  }
  return box;
}

document.title = GAME.title;
let game: Kororin | null = null;
const boot = (): Booted<SaveData> => bootGame<SaveData>({
  audio: manifest as unknown as AudioManifest,
  track: MENU in tracks ? MENU : Object.keys(tracks)[0]!,
  save: { version: 3, defaults: freshSave, migrations },
  create: (app) => (game = new Kororin(app)),
  title: (app) => {
    const home = kororin().makeHome();
    if (home) return { label: 'はなころダイス ホーム', content: home.el };
    const content = document.createElement('div'), d = app.save.data;
    if (d.best > 0) {
      const b = document.createElement('div');
      b.className = 'k-best';
      b.innerHTML = `<span>さいこう ${full(d.best)}</span>`;
      content.append(b);
    }
    if (d.run) {
      const f = document.createElement('button');
      f.type = 'button';
      f.className = 'k-fresh';
      f.textContent = 'はじめから';
      f.addEventListener('click', () => (kororin().wanted = 'new')); // the tap goes on to the gate
      content.append(f);
    }
    return { label: d.run ? 'つづきから はじめる' : 'タップで はじめる', titleNode: logo(), content };
  },
  pauseContent: (app) => pauseScreen(app),
});
function kororin(): Kororin {
  return game!;
}
/** Without WebGL nothing can be drawn: say so instead of showing an empty page. */
function cannotPlay(): void {
  const box = document.createElement('div'), again = document.createElement('button');
  box.className = 'k-none';
  box.textContent = 'この ブラウザでは あそべません';
  again.type = 'button';
  again.textContent = 'もういちど よみこむ';
  again.addEventListener('click', () => location.reload());
  box.append(again);
  document.body.append(box);
}

/** 「ほんとうに？」 has to be read before it can be answered. */
const SURE_MS = 600;
function pauseScreen(app: App<SaveData>): HTMLElement {
  const box = document.createElement('div'), g = kororin(), d = app.save.data;
  g.newScreen();
  box.className = 'k-pause';
  box.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) e.stopPropagation();
  });
  const home = g.show.phase === 'title', order = home ? [] : g.show.S.order, rules = home ? [] : g.rules();
  if (rules.length) {
    const info = document.createElement('div');
    info.className = 'info';
    for (const r of rules) info.insertAdjacentHTML('beforeend', `<span>${r}</span>`);
    box.append(info);
  }
  if (order.length) {
    const list = document.createElement('div');
    list.className = 'list';
    for (const id of order) list.insertAdjacentHTML('beforeend', `<div><img alt="" src="${g.iconOf(id)}">${giftText(id)}</div>`);
    box.append(list);
  }
  const how = document.createElement('div');
  how.className = 'how';
  how.innerHTML = `<h3>あそびかた</h3>${g.orderStrip()}<div>どうぶつを なげると まわりが つぎの こに かわる</div><div>おなじ こが 3びき つながると はじける</div><div>はなの そばで はじけると はなが そだつ</div>`;
  box.append(how);
  const row = document.createElement('div');
  row.className = 'row';
  const toggle = (name: string, key: 'music' | 'effects'): void => {
    const b = document.createElement('button');
    const paint = (): void => {
      b.innerHTML = `<b>${name}</b>${d[key] ? 'あり' : 'なし'}`;
      b.setAttribute('aria-pressed', String(d[key]));
    };
    b.type = 'button';
    b.addEventListener('click', () => {
      d[key] = !d[key];
      app.audio.setMusicMuted(!d.music);
      app.audio.setSfxMuted(!d.effects);
      app.save.write();
      paint();
    });
    paint();
    row.append(b);
  };
  toggle('おんがく', 'music');
  toggle('こうかおん', 'effects');
  if (home) {
    box.append(row);
    return box;
  }
  if (d.done) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<b>ホーム</b>とっておく';
    b.addEventListener('click', () => {
      app.resume();
      g.goHome();
    });
    row.append(b);
  }
  const again = document.createElement('button');
  let asked = 0;
  again.type = 'button';
  again.innerHTML = '<b>はじめから</b>やりなおす';
  again.addEventListener('click', () => {
    if (!asked) {
      asked = performance.now();
      again.innerHTML = '<b>ほんとうに？</b>もういちど おす';
      return;
    }
    if (performance.now() - asked < SURE_MS) return; // the same double tap is no answer
    app.resume();
    g.restart();
  });
  row.append(again);
  box.append(row);
  return box;
}

const booting = document.getElementById('boot');
try {
  boot();
  booting?.remove();
} catch (e) {
  booting?.remove();
  if (document.createElement('canvas').getContext('webgl2')) throw e;
  cannotPlay();
}
