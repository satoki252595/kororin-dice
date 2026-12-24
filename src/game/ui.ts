/** HUD and screens over the canvas: plain DOM, written only when something changed. */
import { CALM, JOY, SPECIES } from '../art/cast';
import { CFG, LEADERS, teamCounts, teamIdOf, teamMult } from '../sim/core';
import { itemName } from '../art/accessories';
import { THEMES } from '../art/world';
import { bar, button, el, flagPic, stars } from './dom';
import type { GiftArt } from './giftart';
import { full, giftColor, giftText, goalText, short, spoken } from './gifts';
import { clamp } from './layout';
import type { Pics } from './pics';
import { LEADER_IDS, leaderName, type Next, type Outcome, type Rec } from './progress';
import './ui.css';

const HEART = '<svg class="heart" viewBox="0 0 24 24"><path d="M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 4-3 7-10 13z" fill="#ff3d7f" stroke="#fff" stroke-width="2.500"/></svg>';

export type Tone = 'white' | 'gold' | 'pink' | 'hot';
const TONES: Record<Tone, [string, string]> = { white: ['#ffffff', '#4a2a9a'], gold: ['#fff36b', '#e2407c'], pink: ['#ffd0e6', '#b0125e'], hot: ['#fff36b', '#d4145a'] };

interface Word {
  text: string;
  y: number;
  size: number;
  tone: Tone;
  life: number;
  tilt: number;
}
export interface Totals {
  /** てん of the island and the sum of its petals. */
  bank: number;
  sum: number;
}

/** A screen that has just opened takes no press that began in its first moments, ms. */
const ARM_MS = 600;
/** The second press of a double tap (up to 0.3 s after the first) must not reach the next screen. */
const QUIET_MS = 380;
/** Frames in a row slower than this (ms) stop the moving pictures of the gift cards. */
const SLOW_MS = 40, SLOW_FRAMES = 10;
/** Moment of the little film that is shown as a still picture. */
const STILL_T = 1.7;

export interface IsleCard {
  /** Index in THEMES. */
  theme: number;
  name: string;
  words: string;
  star: number;
  /** The team already has a gift that makes this animal worth more. */
  mine: boolean;
  goal: number;
}
/** Who holds the record. */
const recName = (r: Rec): string => (r.kind === 'leader' ? `${leaderName(r.id)} リーダー` : r.kind === 'flag' ? (r.id === '0' ? 'はた なし' : `はた ${r.id}`) : THEMES.find((t) => t.id === r.id)?.name ?? 'しま');
/** Warm words for how near the goal was. */
const nearWords = (share: number): string => (share >= 0.8 ? 'あと ちょっと だったね！' : share >= 0.5 ? 'はんぶん こえたよ！' : 'つぎは もっと いける！');

export interface ResultCard {
  win: boolean;
  score: number;
  cleared: number;
  team: readonly string[];
  island: number;
  short: number;
  share: number;
  day: string | null;
  out: Outcome;
}

export interface UiHooks {
  pick(i: number): void;
  isle(i: number): void;
  home(): void;
  share(): void;
  /** The result stands: time to make the picture for sharing. */
  resultShown(o: ResultCard): void;
  again(): void;
  openPause(): void;
}

export class Ui {
  readonly root: HTMLDivElement;
  private readonly hud: HTMLDivElement;
  private readonly shelf: HTMLButtonElement;
  private readonly score: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly fill: HTMLElement;
  private readonly ghost: HTMLElement;
  private readonly goalTag: HTMLDivElement;
  private readonly sum: HTMLDivElement;
  private readonly fav: HTMLDivElement;
  private readonly left: HTMLDivElement;
  private readonly petals: HTMLDivElement[];
  private readonly shoutEl: HTMLDivElement;
  private readonly plusEl: HTMLDivElement;
  private readonly countEl: HTMLElement;
  private readonly chipsEl: HTMLElement;
  private readonly tags: { e: HTMLDivElement; age: number; x: number; y: number }[];
  private readonly flashEl: HTMLDivElement;
  private readonly gifts: HTMLDivElement;
  private readonly cards: HTMLDivElement;
  private readonly giftHead: HTMLHeadingElement;
  private readonly giftTip: HTMLDivElement;
  private readonly giftGoal: HTMLDivElement;
  private readonly orderEl: HTMLDivElement;
  private readonly leadEl: HTMLDivElement;
  private readonly map: HTMLDivElement;
  private readonly isles: HTMLDivElement;
  private readonly pics: Pics;
  private readonly art: GiftArt;
  private readonly hooks: UiHooks;
  /** When the last press began, wherever it was. */
  private downAt = -1e9;
  /** Presses that begin before this moment do nothing on any button. */
  private quietTill = -1e9;
  private cardsArmed: (e: MouseEvent) => boolean = () => true;
  private film = { turn: 0, at: 0, t: -1, slow: 0, still: false, draws: 0 };
  private films: { c: CanvasRenderingContext2D; id: string; w: number; h: number; dpr: number }[] = [];
  private sheet: HTMLDivElement | null = null;
  private queue: Word[] = [];
  private word: (Word & { age: number; scale: number }) | null = null;
  private plus = { age: 9, x: 0, y: 0 };
  private flash = 0;
  private W = 375;
  private H = 549;
  private safeTop = 0;
  private topZone = 128;

  private real = 0;
  private shown = 0;
  private guess: Totals | null = null;
  private now: Totals = { bank: 0, sum: 0 };
  private goal = 1;
  private readonly last = new Map<HTMLElement, string>();
  calm = false;
  t = 0;

  constructor(parent: HTMLElement, art: GiftArt, pics: Pics, hooks: UiHooks) {
    this.art = art;
    this.pics = pics;
    this.hooks = hooks;
    this.root = el('div', 'k-ui', parent);
    this.hud = el('div', 'k-hud off', this.root);
    this.petals = [0, 1, 2, 3].map(() => el('div', 'k-petal off', this.hud));
    this.score = el('div', 'k-score k-out', this.hud);
    this.bar = el('div', 'k-bar', this.hud);
    this.ghost = el('b', '', this.bar);
    this.fill = el('i', '', this.bar);
    this.goalTag = el('div', 'k-goal', this.bar);
    this.sum = el('div', 'k-sum', this.hud);
    this.shelf = el('button', 'k-shelf', this.hud);
    this.shelf.type = 'button';
    this.shelf.setAttribute('aria-label', 'チームを みる');
    this.shelf.addEventListener('click', () => hooks.openPause());
    this.orderEl = el('div', 'k-orderbar off', this.hud);
    this.leadEl = el('div', 'k-lead off', this.hud);
    this.fav = el('div', 'k-fav', this.hud);
    this.left = el('div', 'k-left', this.hud);
    this.plusEl = el('div', 'k-plus off', this.root);
    this.countEl = el('b', '', this.plusEl);
    this.chipsEl = el('span', '', this.plusEl);
    this.tags = [0, 1, 2, 3, 4, 5].map(() => ({ e: el('div', 'k-tag off', this.root), age: 9, x: 0, y: 0 }));
    this.shoutEl = el('div', 'k-shout off', this.root);
    this.gifts = el('div', 'k-gifts off', this.root);
    this.giftHead = el('h2', '', this.gifts);
    this.giftTip = el('div', 'k-tip gone', this.gifts);
    this.cards = el('div', 'k-cards', this.gifts);
    this.giftGoal = el('div', 'k-nextgoal', this.gifts);
    this.map = el('div', 'k-gifts k-map off', this.root);
    el('h2', '', this.map, 'どっちの しまに いく？');
    this.isles = el('div', 'k-isles', this.map);
    this.flashEl = el('div', 'k-flash', this.root);
    document.addEventListener('pointerdown', (e) => {
      // when the finger came down, not when a busy page heard of it
      const now = performance.now(), late = now - e.timeStamp;
      this.downAt = late > 0 && late < 1000 ? e.timeStamp : now;
    }, true);
    // only the click is swallowed: a touch that ends still reaches the start gate, which wakes the sound with it
    document.addEventListener('click', (e) => {
      const at = this.pressed(e);
      if (at === null || at >= this.quietTill) return;
      e.stopPropagation();
      e.preventDefault();
    }, true);
  }
  /** When the press of this click began; null for a key or a screen reader, which click without one. */
  private pressed(e: MouseEvent): number | null {
    return e.detail === 0 || performance.now() - this.downAt > 3000 ? null : this.downAt;
  }
  /** Another screen has just come up: the rest of a double tap must not press what is on it. */
  newScreen(): void {
    this.quietTill = performance.now() + QUIET_MS;
  }

  /**
   * A player who taps to hurry must not press what appears under the finger: `e` fades in, and the
   * returned test says whether a click counts, by the time its press began.
   */
  private arm(e: HTMLElement): (ev: MouseEvent) => boolean {
    const from = performance.now() + ARM_MS;
    e.classList.remove('k-arm');
    void e.offsetWidth;
    e.classList.add('k-arm');
    return (ev) => (this.pressed(ev) ?? performance.now()) >= from;
  }

  resize(W: number, H: number, safeTop: number, topZone: number): void {
    this.W = W;
    this.H = H;
    this.safeTop = safeTop;
    this.topZone = topZone;
    this.root.classList.toggle('k-tall', topZone - safeTop >= 140);
    this.sizeFilms();
    this.drawFilms(); // a new size empties a canvas, and calm cards are drawn only once
  }
  private text(e: HTMLElement, s: string): void {
    if (this.last.get(e) === s) return;
    this.last.set(e, s);
    e.textContent = s;
  }
  private html(e: HTMLElement, s: string): void {
    if (this.last.get(e) === s) return;
    this.last.set(e, s);
    e.innerHTML = s;
  }
  showHud(on: boolean): void {
    this.hud.classList.toggle('off', !on);
  }

  // ---------------------------------------------------------------- top strip

  /** `got` = gifts in the order taken; `at` = island being played (CFG.islands = the King). */
  setShelf(got: readonly string[], at: number): void {
    const count: Record<string, number> = {};
    for (const id of got) count[id] = (count[id] ?? 0) + 1;
    const of = teamCounts(count), mult = teamMult(count);
    let s = '';
    for (let i = 0; i < CFG.islands; i++) {
      const id = got[i];
      s += id ? `<span class="got${mult > 1 && of[teamIdOf(id)]! >= 2 ? ' mate' : ''}" style="--tc:${giftColor(id)[1]}" data-id="${id}"><img alt="" src="${this.art.icon(id)}"></span>` : `<span class="${i === at ? 'now' : ''}"></span>`;
    }
    if (mult > 1) s += `<em>×${mult}</em>`;
    this.html(this.shelf, s + `<span class="boss ${at >= CFG.islands ? 'now' : ''}" data-id="crown"></span>`);
  }
  /** Middle of the crown on the shelf, in screen px of the game column. */
  crownAt(): { x: number; y: number } {
    const e = this.shelf.querySelector<HTMLElement>('.boss')!;
    return { x: this.shelf.offsetLeft + e.offsetLeft + e.offsetWidth / 2, y: this.shelf.offsetTop + e.offsetTop + e.offsetHeight / 2 };
  }
  /** The icon of a gift jumps: it just made the score bigger. */
  work(id: string): void {
    for (const e of id === 'lead' ? [this.leadEl] : this.shelf.querySelectorAll<HTMLElement>(`[data-id="${id}"]`)) {
      e.classList.remove('work');
      void e.offsetWidth;
      e.classList.add('work');
    }
  }
  /** The leader sits on a cushion beside the tray. */
  setLeader(id: string | null): void {
    this.leadEl.classList.toggle('off', !id);
    if (id) this.html(this.leadEl, `<img alt="リーダー" src="${this.pics.face(LEADERS[id]!.sp)}">`);
  }
  setIsland(o: { goal: number; star: number; king: boolean; starVal: number }): void {
    this.goal = Math.max(1, o.goal);
    this.bar.classList.toggle('off', o.king);
    this.text(this.goalTag, `めあて ${goalText(o.goal)}`);
    this.fav.classList.toggle('off', o.star < 0);
    if (o.star >= 0) this.html(this.fav, `<span class="pic"><img alt="" src="${this.art.face(o.star, JOY)}"></span><span class="txt">ほし ×${o.starVal}</span>`);
  }
  setLeft(n: number, hearts: number, king: boolean, mult = 1): void {
    this.left.classList.toggle('last', n === 1 && !king);
    this.html(this.left, `<span class="pic">${n}${hearts > 0 && !king ? HEART : ''}</span><span class="txt${mult > 1 ? ' five' : ''}">${mult > 1 ? `てん×${mult}` : 'のこり'}</span>`);
  }
  /** The true numbers of the island. The big number runs after them. */
  setTotals(t: Totals, jump = false): void {
    this.now = t;
    this.real = t.bank * t.sum;
    if (jump) this.shown = this.real;
  }
  /** A number of its own (bloom, King), without the island's formula. */
  setBig(n: number, line: string | null, jump = false): void {
    this.real = n;
    if (jump) this.shown = n;
    this.customLine = line;
  }
  private customLine: string | null = null;
  freeLine(): void {
    this.customLine = null;
  }
  /** What the aimed throw would do: the new totals (not for the King) and one line in words. */
  setGuess(t: Totals | null, line: string | null = null): void {
    this.guess = t;
    this.plate = t && line !== null ? `${line} → ${full(t.bank * t.sum)}` : line;
  }
  private plate: string | null = null;
  /** Page width for which the line under the bar was fitted. */
  private sumFor = 0;
  /** What stands in the line under the bar when nothing else does (the first lesson). */
  setNote(html: string | null): void {
    this.note = html;
  }
  private note: string | null = null;
  /** Who comes after whom, in the place of the still empty shelf. */
  setOrder(on: boolean): void {
    if (on) this.html(this.orderEl, this.order());
    this.orderEl.classList.toggle('off', !on);
    this.shelf.classList.toggle('off', on);
  }
  /** Who comes after whom: the one thing to know about these dice. */
  order(): string {
    return `<span class="k-order">${SPECIES.map((s, v) => `<img alt="${s.name}" src="${this.art.face(v, CALM)}">`).join('<i>→</i>')}<i>↺</i></span>`;
  }
  get counting(): boolean {
    return this.shown !== this.real;
  }

  setPetal(n: number, x: number, y: number, value: number, o: { up: number; open: boolean; show: boolean }): void {
    const e = this.petals[n]!;
    e.classList.toggle('off', !o.show);
    if (!o.show) return;
    e.classList.toggle('open', o.open);
    e.classList.toggle('up', o.up > 0);
    this.text(e, String(value + o.up));
    const s = o.up > 0 ? 1.25 + Math.sin(this.t * 10) * 0.08 : 1;
    e.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-50%) scale(${s.toFixed(2)})`;
  }
  hidePetals(from = 0): void {
    for (let i = from; i < 4; i++) this.petals[i]!.classList.add('off');
  }

  // ---------------------------------------------------------------- words

  /** One big word at a time. `wait` lines up behind the word that is showing. */
  shout(text: string, o: { y?: number; size?: number; tone?: Tone; life?: number; tilt?: number; wait?: boolean } = {}): void {
    const w: Word = { text, y: o.y ?? this.topZone + 42, size: o.size ?? 38, tone: o.tone ?? 'white', life: o.life ?? 0.8, tilt: o.tilt ?? -5 };
    if (o.wait && this.word) {
      this.queue = [...this.queue.slice(-1), w];
      return;
    }
    this.queue = [];
    this.showWord(w);
  }
  private showWord(w: Word): void {
    const e = this.shoutEl, [fill, line] = TONES[w.tone];
    e.style.setProperty('--fill', fill);
    e.style.setProperty('--line', line);
    e.style.fontSize = `${w.size}px`;
    this.text(e, w.text);
    e.classList.remove('off');
    const wide = e.offsetWidth + w.size * 0.5;
    this.word = { ...w, age: 0, scale: Math.min(1, (this.W - 34) / wide) };
    this.poseWord();
  }
  private poseWord(): void {
    const w = this.word!, t = w.age;
    const pop = this.calm ? 1 : t < 0.32 ? 1 - Math.exp(-t * 14) * Math.cos(t * 22) : 1, out = clamp((w.life - t) / 0.15, 0, 1);
    this.shoutEl.style.opacity = out.toFixed(2);
    this.shoutEl.style.transform = `translate(-50%,-50%) translateY(${Math.round(w.y - (1 - out) * 14)}px) rotate(${w.tilt}deg) scale(${(w.scale * pop).toFixed(3)})`;
  }
  clearWords(): void {
    this.word = null;
    this.queue = [];
    this.shoutEl.classList.add('off');
    this.plus.age = 9;
    this.plusEl.classList.add('off');
    for (const t of this.tags) {
      t.age = 9;
      t.e.classList.add('off');
    }
  }
  /** A small sign over a creature ("+1"). */
  tag(text: string, x: number, y: number): void {
    const t = this.tags.reduce((a, b) => (b.age > a.age ? b : a));
    this.text(t.e, text);
    Object.assign(t, { age: 0, x, y });
    t.e.classList.remove('off');
  }
  /** Where it happened: how many popped in this throw so far, growing with them, and the "+120". */
  gain(text: string, x: number, y: number, count = 0): void {
    this.text(this.countEl, count ? `${count}こ！` : '');
    if (count) this.countEl.style.fontSize = `${Math.round(28 + 28 * clamp((count - 3) / 17, 0, 1))}px`;
    this.text(this.chipsEl, text);
    this.plus = { age: 0, x: clamp(x, 60, this.W - 60), y: clamp(y, this.topZone + (count > 9 ? 100 : 82), this.H - 150) }; // never under the big word
    this.plusEl.classList.remove('off');
  }
  flashNow(a: number): void {
    if (!this.calm) this.flash = Math.max(this.flash, a);
  }

  // ---------------------------------------------------------------- gift screen

  showGifts(offer: readonly string[], order: readonly string[], o: { head: string; next: string; tip?: string }): void {
    const own: Record<string, number> = {};
    for (const id of order) own[id] = (own[id] ?? 0) + 1;
    this.text(this.giftHead, o.head);
    this.text(this.giftGoal, o.next);
    this.text(this.giftTip, o.tip ?? '');
    this.giftTip.classList.toggle('gone', !o.tip);
    this.cardsArmed = this.arm(this.cards);
    this.cards.classList.remove('done');
    this.cards.textContent = '';
    this.films = [];
    offer.forEach((id, i) => {
      const b = el('button', 'k-card', this.cards), [a, c] = giftColor(id);
      b.type = 'button';
      b.dataset.gift = id;
      b.style.setProperty('--a', a);
      b.style.setProperty('--b', c);
      const cv = el('canvas', '', el('div', 'film', b)), txt = el('div', 'txt', b);
      const p = el('div', 'chip', txt), row = el('div', 'name', txt);
      el('img', 'icon', row).src = this.art.icon(id);
      const name = el('span', '', row);
      for (const w of giftText(id).split(' ')) {
        el('b', '', name).textContent = w;
        name.append(' ');
      }
      // whose card it is, and whether it makes a pair: then everything is worth twice as much
      const after = teamMult({ ...own, [id]: (own[id] ?? 0) + 1 }), up = after > teamMult(own), who = teamIdOf(id);
      p.classList.toggle('up', up);
      el('img', '', p).src = this.art.face(who, JOY);
      p.append(up ? `ペア！ てん ×${after}` : `${SPECIES[who]!.name}の なかま`);
      this.films.push({ c: cv.getContext('2d')!, id, w: 0, h: 0, dpr: 1 });
      b.addEventListener('click', (e) => {
        if (this.cards.classList.contains('done') || !this.cardsArmed(e)) return;
        this.cards.classList.add('done');
        b.classList.add('pick');
        this.hooks.pick(i);
      });
    });
    this.gifts.classList.remove('off');
    this.hud.classList.add('quiet');
    this.film = { turn: 0, at: performance.now(), t: this.t, slow: 0, still: false, draws: 0 };
    this.sizeFilms();
    this.drawFilms();
  }
  private sizeFilms(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const f of this.films) {
      const cv = f.c.canvas;
      f.w = cv.clientWidth;
      f.h = cv.clientHeight;
      f.dpr = dpr;
      cv.width = Math.round(f.w * dpr);
      cv.height = Math.round(f.h * dpr);
    }
  }
  private drawFilms(): void {
    this.films.forEach((_, i) => this.drawFilm(i));
  }
  private drawFilm(i: number): void {
    const f = this.films[i];
    if (!f?.w) return;
    this.film.draws++;
    f.c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    this.art.demo(f.c, f.id, f.w, f.h, this.calm || this.film.still ? STILL_T : this.t + i * 0.5);
  }
  /**
   * Once per picture, however many steps of time it holds: one card after the other moves on, so
   * each runs at a third of the frame rate. A phone that cannot do even that gets still pictures.
   */
  frame(now: number): void {
    const f = this.film, gap = now - f.at, passed = this.t - f.t;
    f.at = now;
    f.t = this.t;
    if (!this.films.length || this.calm || f.still || passed === 0) return;
    f.slow = gap > SLOW_MS ? f.slow + 1 : 0;
    f.still = f.slow >= SLOW_FRAMES;
    // all of them for the last time, or after a leap in time (tests)
    if (f.still || passed > 0.4) this.drawFilms();
    else this.drawFilm(f.turn++ % this.films.length);
  }
  hideGifts(): void {
    this.hud.classList.remove('quiet');
    this.gifts.classList.add('off');
    this.films = [];
  }
  get giftsOpen(): boolean {
    return this.films.length > 0;
  }

  // ---------------------------------------------------------------- the map

  showMap(list: readonly IsleCard[], starVal: number): void {
    this.isles.textContent = '';
    this.isles.classList.remove('done');
    const armed = this.arm(this.isles);
    list.forEach((o, i) => {
      const b = button('k-isle', this.isles, `<img class="land" alt="" src="${this.pics.land(o.theme)}"><b class="name">${o.name}</b><span class="words">${o.words.split(' ').map((w) => `<span>${w}</span>`).join(' ')}</span>` +
        `<span class="star${o.mine ? ' mine' : ''}"><img alt="${SPECIES[o.star]!.name}" src="${this.art.face(o.star, JOY)}">ほし ×${starVal}</span><span class="goal">めあて ${goalText(o.goal)}</span>`, (e) => {
        if (this.isles.classList.contains('done') || !armed(e)) return;
        this.hooks.isle(i);
      });
      b.dataset.isle = String(i);
    });
    this.map.classList.remove('off');
    this.hud.classList.add('quiet');
  }
  pickIsle(i: number): void {
    this.isles.classList.add('done');
    this.isles.children[i]?.classList.add('pick');
  }
  hideMap(): void {
    this.hud.classList.remove('quiet');
    this.map.classList.add('off');
  }

  // ---------------------------------------------------------------- sheets

  private openSheet(html: string, buttons: readonly { cls: string; html: string; run: () => void }[]): void {
    this.closeSheet();
    const s = (this.sheet = el('div', 'k-sheet', this.root));
    s.innerHTML = html;
    const row = el('div', 'k-row', s), armed = this.arm(row);
    for (const b of buttons) button(b.cls, row, b.html, (e) => {
      if (armed(e)) b.run();
    });
  }
  closeSheet(): void {
    this.sheet?.remove();
    this.sheet = null;
    for (const e of this.around) e.remove();
    this.around = [];
  }
  /** What stands around the result card. */
  private around: HTMLElement[] = [];
  /** The picture is ready: now the button has something to show. */
  shareReady(): void {
    this.sheet?.querySelector('.wait')?.classList.remove('wait');
  }
  get sheetTop(): number {
    return this.sheet?.offsetTop ?? this.H;
  }
  get sheetOpen(): boolean {
    return !!this.sheet;
  }
  /** Missed the goal, but there is another try at this island. */
  showMiss(o: { lack: number; goal: number; share: number; tip: string }): void {
    this.openSheet(
      `<div class="head">${o.share > 0.7 ? 'おしい！' : 'もう ちょっと！'}</div><div class="near">なげる かずが なくなった</div><div class="near">めあて ${short(o.goal)}まで あと</div><div class="big">${short(o.lack)}</div>` +
        `<div class="meter"><i style="transform:scaleX(${clamp(o.share, 0.02, 1).toFixed(3)})"></i></div>` +
        `<div class="tip">${o.tip}</div><div class="once">${HEART.replace('class="heart"', 'class="broken l"')}${HEART.replace('class="heart"', 'class="broken r"')}<span>あと 1かい！</span></div>`,
      [{ cls: 'k-go', html: 'もういちど！', run: () => this.hooks.again() }],
    );
  }
  private nextRow(n: Next): string {
    const pic = n.kind === 'leader' ? `<img class="dark" alt="" src="${this.art.face(LEADERS[n.id]!.sp, JOY)}">` : n.kind === 'flag' ? flagPic(n.n) : `<img class="dark" alt="" src="${this.pics.item(0, n.id)}">`;
    const name = n.kind === 'leader' ? `${LEADER_IDS.indexOf(n.id) + 1}にんめの リーダー` : n.kind === 'flag' ? `はた ${n.n}` : `「${itemName(n.id)}」`;
    return `<div class="next">${pic}<div><b>つぎは ${name}</b><span>${n.words}</span>${bar(n.share)}</div></div>`;
  }
  showResult(o: ResultCard): void {
    const { out } = o, before = out.dayBest ?? out.before;
    const near = o.win ? '' : `<div class="near">しま ${o.island} の めあてまで あと ${short(o.short)}${bar(o.share)}</div>`;
    const recs = out.recs.length ? `<div class="recs"><span>${out.recs.map(recName).join('・')} しんきろく！</span></div>` : '';
    const team = o.team.map((id) => `<img alt="${giftText(id)}" src="${this.art.icon(id)}">`).join('');
    const best = o.score <= 0 ? '' : out.isBest ? `${o.day ? 'きょうの ' : ''}しんきろく！` : `${o.day ? 'きょうの ' : ''}さいこう ${spoken(Math.max(before, o.score))}`;
    this.openSheet(
      `<div class="head">${o.win ? 'おうさまの おまつり！' : nearWords(o.share)}<span class="stars">${stars(o.cleared)}</span></div><div class="big">${spoken(o.score)}</div>` +
        `<div class="best${out.isBest && o.score > 0 ? ' new' : ''}">${best}${out.stamp ? '<i>スタンプ +1</i>' : ''}</div>${recs}${near}<div class="team">${team}</div>${out.next ? this.nextRow(out.next) : ''}`,
      [{ cls: 'k-btn blue wait', html: 'みせる', run: () => this.hooks.share() }, { cls: 'k-btn pink wide', html: 'もういちど', run: () => this.hooks.again() }],
    );
    const big = this.sheet!.querySelector<HTMLElement>('.big')!;
    if (big.scrollWidth > big.clientWidth) big.style.fontSize = `${Math.floor((36 * big.clientWidth) / big.scrollWidth) - 1}px`;
    const home = button('k-round k-homebtn', this.root, 'ホーム', (e) => {
      if (armed(e)) this.hooks.home();
    }), armed = this.arm(home);
    this.around.push(home);
    const [item] = out.items, many = out.items.length;
    if (item) {
      // one pill, whatever was won: everything else is in the picture book
      const pill = el('div', `k-newitem${many > 1 ? ' many' : ' k-in'}`, this.root, many > 1 ? `きせかえ ${many}こ！ ずかんで きせてね` : `<img alt="" src="${this.pics.item(0, item)}">あたらしい！ ${itemName(item)}`);
      pill.style.bottom = `${this.H - this.sheetTop + 12}px`;
      this.around.push(pill);
    }
    this.hooks.resultShown(o);
  }

  // ---------------------------------------------------------------- every frame

  update(dt: number): void {
    this.t += dt;
    if (this.shown !== this.real) {
      const d = this.real - this.shown;
      const step = Math.sign(d) * Math.max(7, Math.ceil(Math.abs(d) * Math.min(1, dt * 11)));
      this.shown = Math.abs(d) <= Math.abs(step) ? this.real : this.shown + step;
    }
    const g = this.guess, guessed = g ? g.bank * g.sum : 0;
    // the big number is always the real one; what the throw would make of it stands in the pill
    const big = full(this.shown);
    this.text(this.score, big);
    this.score.classList.toggle('met', this.customLine === null && this.shown >= this.goal);
    const push = 1 + clamp((this.real - this.shown) / (this.real + 1), 0, 1) * 0.24, fit = Math.min(1, (this.W - 24) / (big.length * 25));
    this.style(this.score, `scale(${(push * fit).toFixed(3)})`);
    const share = clamp(this.shown / this.goal, 0, 1);
    this.style(this.fill, `scaleX(${share.toFixed(3)})`);
    this.style(this.ghost, `scaleX(${(g ? clamp(guessed / this.goal, 0, 1) : 0).toFixed(3)})`);
    this.bar.classList.toggle('full', share >= 1);
    const t = this.now, line = this.plate ?? this.customLine ?? this.note ?? `てん ${full(t.bank)} × <em>✿</em>${t.sum}`;
    this.sum.classList.toggle('plate', this.plate !== null);
    this.sum.classList.toggle('win', !!g && guessed >= this.goal);
    if (this.last.get(this.sum) !== line || this.sumFor !== this.W) {
      this.html(this.sum, line);
      this.sumFor = this.W;
      this.sum.style.transform = `translateX(-50%) scale(${Math.min(1, (this.W - 12) / this.sum.offsetWidth).toFixed(3)})`;
    }

    if (this.word) {
      this.word.age += dt;
      if (this.word.age >= this.word.life) {
        this.word = null;
        const n = this.queue.shift();
        if (n) this.showWord(n);
        else this.shoutEl.classList.add('off');
      } else this.poseWord();
    }
    const p = this.plus;
    if (p.age < 0.8) {
      p.age += dt;
      if (p.age >= 0.8) this.plusEl.classList.add('off');
      else {
        this.plusEl.style.opacity = clamp((0.8 - p.age) / 0.2, 0, 1).toFixed(2);
        this.style(this.plusEl, `translate(-50%,-50%) translate(${Math.round(p.x - this.W / 2)}px,${Math.round(p.y - p.age * 34)}px)`);
      }
    }
    for (const s of this.tags) {
      if (s.age >= 0.9) continue;
      s.age += dt;
      if (s.age >= 0.9) s.e.classList.add('off');
      else this.style(s.e, `translate(-50%,-50%) translate(${Math.round(s.x)}px,${Math.round(s.y - s.age * 20)}px) scale(${(this.calm ? 1 : 1 + Math.max(0, 0.2 - s.age) * 2.5).toFixed(2)})`);
    }
    if (this.flash > 0 || this.last.get(this.flashEl)) {
      this.flash = Math.max(0, this.flash - dt * 3.2);
      const s = this.flash > 0 ? this.flash.toFixed(2) : '';
      this.last.set(this.flashEl, s);
      this.flashEl.style.opacity = s || '0';
    }
  }
  private style(e: HTMLElement, transform: string): void {
    if (e.style.transform !== transform) e.style.transform = transform;
  }
  get safe(): number {
    return this.safeTop;
  }
  get values(): { shown: number; real: number; guess: number | null; word: string | null; film: { draws: number; still: boolean } } {
    return { film: { draws: this.film.draws, still: this.film.still }, shown: this.shown, real: this.real, guess: this.guess ? this.guess.bank * this.guess.sum : null, word: this.word?.text ?? null };
  }
}
