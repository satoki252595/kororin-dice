/** Wires the shell, the rules, the stage and the screens together. */
import manifest from '../audio/manifest.json';
import { Portraits } from '../art/portraits';
import { bootGame, GAME, type App, type AudioManifest, type FrameInfo, type Game, type GameRect, type PointerHandlers } from '../shell';
import { botMove } from '../sim/bots';
import { GIFTS, rng } from '../sim/core';
import { Director, type Progress } from './director';
import { GiftArt } from './giftart';
import { full, giftText } from './gifts';
import { Ui } from './ui';
import { View } from './view';

interface SaveData {
  runs: number;
  wins: number;
  best: number;
  /** Most islands cleared in one run. */
  far: number;
  /** Gifts taken at least once. */
  seen: string[];
  music: boolean;
  effects: boolean;
  /** An unfinished run: its seed and every command; playing them again gives the same state. */
  run: Progress | null;
}
const MENU = 'menu';
const tracks = manifest.tracks as Record<string, unknown>;
const sounds = manifest.sfx as Record<string, unknown>;

/** Finger to die: from the tray the die runs ahead of the thumb, over the garden it floats above. */
const GAIN = 2.6, ABOVE = 56;

class Kororin implements Game {
  private readonly app: App<SaveData>;
  private readonly view: View;
  private readonly art: GiftArt;
  private readonly ui: Ui;
  readonly show: Director;
  /** The title offers to go on with the run; its small button starts afresh. */
  fresh = false;
  private simT = 0;
  private drawnT = 0;
  private titleT = 0;
  private hold: 'tray' | 'garden' | null = null;
  private sticky = false;
  private bot: { name: string; wait: number; m: number; r: () => number } | null = null;

  constructor(app: App<SaveData>) {
    this.app = app;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.view = new View(app.viewport.canvas, app.repaints);
    this.art = new GiftArt(this.view.portraits);
    this.ui = new Ui(app.viewport.root, this.art, {
      pick: (i) => void this.show.act({ type: 'gift', i }),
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
          if (name in sounds) app.audio.sfx.play(name, o);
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
        save: (run) => {
          app.save.data.run = run;
          app.save.write();
        },
        finished: (score, win, cleared) => {
          const d = app.save.data, old = d.best;
          d.best = Math.max(d.best, score);
          d.far = Math.max(d.far, cleared);
          if (win) d.wins++;
          app.save.write();
          app.telemetry.push({ t: 'over', seed: this.show.seed, score, win, cleared, team: this.show.S.order });
          return old;
        },
        newSeed: () => {
          app.save.data.runs++;
          app.save.write();
          return this.newSeed();
        },
        gift: (id) => {
          if (!app.save.data.seen.includes(id)) app.save.data.seen.push(id);
        },
      },
    );
    this.view.setTheme(0, true);
    this.view.reset(1);
    this.applySound();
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
    this.show.start(seed);
    this.view.calmSky();
  }
  /** A shortcut for testers: a run that already stands on island `n` (6 = the King). */
  jump(n: number): void {
    const { show } = this, r = rng(5);
    for (let seed = show.seed; seed < show.seed + 400; seed++) {
      show.start(seed);
      for (let m = 0; show.S.island < n - 1 && !show.S.over && m < 80; m++) {
        const c = botMove('plan:match', show.S, r, m);
        if (c) show.run.cmd(c);
      }
      if (!show.S.over && show.S.phase === 'gift') show.run.cmd({ type: 'gift', i: 0 });
      if (!show.S.over && show.S.island === n - 1) break;
    }
    show.adopt();
  }
  iconOf(id: string): string {
    return this.art.icon(id);
  }
  restart(): void {
    this.app.save.data.runs++;
    this.start(this.newSeed(), 1);
  }
  seed = (): number => this.show.seed;
  stage = (): number => this.show.S.island + 1;

  state(): unknown {
    return { ...this.show.snapshot(), ui: this.ui.values, draw: this.view.stats, best: this.app.save.data.best };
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
    jump: (n: number) => this.jump(n),
    bot: (name: string | null = 'human:match') => {
      this.bot = name ? { name, wait: 0.4, m: 0, r: rng(this.show.seed + 99) } : null;
      return name;
    },
    /** The cast as one big picture, for the icons (tools/release/icon-art.mjs). */
    cast: () => new Portraits(this.view.renderer, this.app.repaints, 512).canvas.toDataURL(),
    /** The command a bot would give now, without giving it. */
    advise: (name = 'human:match') => botMove(name, this.show.S, rng(this.show.S.throwsUsed + 7), this.show.S.throwsUsed),
    gifts: () => GIFTS.map((g) => ({ id: g.id, text: giftText(g.id), icon: this.art.icon(g.id) })),
    /** Show these three gifts on the gift screen (pictures only). */
    offer: (ids: string[]) => this.show.fakeOffer(ids),
    grant: (ids: string[]) => this.show.grant(ids),
    result: (o: Parameters<Ui['showResult']>[0]) => this.ui.showResult(o),
    miss: (n: number, share: number) => this.ui.showMiss(n, share),
  };

  onStart(): void {
    const { save, audio } = this.app, old = this.fresh ? null : save.data.run;
    if (!old) save.data.runs++;
    this.show.teach = save.data.runs <= 1;
    this.simT = this.drawnT = 0;
    this.show.start(old?.seed ?? this.newSeed(), old?.cmds ?? []);
    save.write();
    if ('start' in sounds) audio.sfx.play('start');
  }
  onPause(): void {
    this.letGo();
  }
  isSafe(): boolean {
    return this.show.phase === 'over';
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
      const h = view.layout.hand(show.slot), dy = p.y - start.y;
      if (dy > -18) {
        show.setAim(null);
        return;
      }
      const L = view.layout;
      this.aimAt(Math.max(20, Math.min(L.W - 20, h.x + (p.x - start.x) * GAIN)), Math.max(L.top + 6, h.y + dy * GAIN));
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
    } else if (show.phase === 'gift' || (show.ready && !show.rolling)) {
      const c = show.S.phase === 'gift' && show.phase !== 'gift' ? null : botMove(b.name, show.S, b.r, b.m++);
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
const booted = bootGame<SaveData>({
  audio: manifest as unknown as AudioManifest,
  track: MENU in tracks ? MENU : Object.keys(tracks)[0]!,
  save: { version: 1, defaults: () => ({ runs: 0, wins: 0, best: 0, far: 0, seen: [], music: true, effects: true, run: null }) },
  create: (app) => new Kororin(app),
  title: (app) => {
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
      f.addEventListener('click', () => (kororin().fresh = true)); // the tap goes on to the gate
      content.append(f);
    }
    return { label: d.run ? 'つづきから はじめる' : 'タップで はじめる', titleNode: logo(), content };
  },
  pauseContent: (app) => pauseScreen(app),
});
function kororin(): Kororin {
  return booted.game as Kororin;
}

function pauseScreen(app: App<SaveData>): HTMLElement {
  const box = document.createElement('div'), g = kororin(), d = app.save.data;
  box.className = 'k-pause';
  box.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) e.stopPropagation();
  });
  const order = g.show.S.order;
  if (order.length) {
    const list = document.createElement('div');
    list.className = 'list';
    for (const id of order) list.insertAdjacentHTML('beforeend', `<div><img alt="" src="${g.iconOf(id)}">${giftText(id)}</div>`);
    box.append(list);
  }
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
  const again = document.createElement('button');
  let sure = false;
  again.type = 'button';
  again.innerHTML = '<b>はじめから</b>やりなおす';
  again.addEventListener('click', () => {
    if (!sure) {
      sure = true;
      again.innerHTML = '<b>ほんとうに？</b>もういちど おす';
      return;
    }
    app.resume();
    g.restart();
  });
  row.append(again);
  box.append(row);
  return box;
}
