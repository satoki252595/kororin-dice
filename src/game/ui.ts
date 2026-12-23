/** HUD and screens over the canvas: plain DOM, written only when something changed. */
import { JOY } from '../art/cast';
import { CFG, teamIdOf, teamMult, teamOf } from '../sim/core';
import type { GiftArt } from './giftart';
import { full, giftColor, giftText, short } from './gifts';
import { clamp } from './layout';
import './ui.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.appendChild(e);
  return e;
};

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

export interface UiHooks {
  pick(i: number): void;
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
  private readonly flashEl: HTMLDivElement;
  private readonly gifts: HTMLDivElement;
  private readonly cards: HTMLDivElement;
  private readonly giftHead: HTMLHeadingElement;
  private readonly giftGoal: HTMLDivElement;
  private readonly art: GiftArt;
  private readonly hooks: UiHooks;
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

  constructor(parent: HTMLElement, art: GiftArt, hooks: UiHooks) {
    this.art = art;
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
    this.fav = el('div', 'k-fav', this.hud);
    this.left = el('div', 'k-left', this.hud);
    this.plusEl = el('div', 'k-plus off', this.root);
    this.shoutEl = el('div', 'k-shout off', this.root);
    this.gifts = el('div', 'k-gifts off', this.root);
    this.giftHead = el('h2', '', this.gifts);
    this.cards = el('div', 'k-cards', this.gifts);
    this.giftGoal = el('div', 'k-nextgoal', this.gifts);
    this.flashEl = el('div', 'k-flash', this.root);
  }

  resize(W: number, H: number, safeTop: number, topZone: number): void {
    this.W = W;
    this.H = H;
    this.safeTop = safeTop;
    this.topZone = topZone;
    this.root.classList.toggle('k-tall', topZone - safeTop >= 140);
    this.sizeFilms();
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
    const { team } = teamOf(count), mult = teamMult(count);
    let s = '';
    for (let i = 0; i < CFG.islands; i++) {
      const id = got[i];
      s += id ? `<span class="got${mult > 1 && teamIdOf(id) === team ? ' mate' : ''}" style="--tc:${giftColor(id)[1]}" data-id="${id}"><img alt="" src="${this.art.icon(id)}"></span>` : `<span class="${i === at ? 'now' : ''}"></span>`;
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
    for (const e of this.shelf.querySelectorAll<HTMLElement>(`[data-id="${id}"]`)) {
      e.classList.remove('work');
      void e.offsetWidth;
      e.classList.add('work');
    }
  }
  setIsland(o: { goal: number; star: number; king: boolean }): void {
    this.goal = Math.max(1, o.goal);
    this.bar.classList.toggle('off', o.king);
    this.text(this.goalTag, `めあて ${short(o.goal)}`);
    this.fav.classList.toggle('off', o.star < 0);
    if (o.star >= 0) this.html(this.fav, `<span class="pic"><img alt="" src="${this.art.face(o.star, JOY)}"></span><span class="txt">×${CFG.starVal}</span>`);
  }
  setLeft(n: number, hearts: number, king: boolean): void {
    this.left.classList.toggle('last', n === 1 && !king);
    this.html(this.left, `<span class="pic">${n}${hearts > 0 && !king ? '<svg class="heart" viewBox="0 0 24 24"><path d="M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 4-3 7-10 13z" fill="#ff3d7f" stroke="#fff" stroke-width="2.500"/></svg>' : ''}</span><span class="txt">のこり</span>`);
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
    this.plate = line;
  }
  private plate: string | null = null;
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
    this.word = { ...w, age: 0, scale: Math.min(1, (this.W - 20) / wide) };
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
  }
  /** The small "+120" where it happened. */
  gain(text: string, x: number, y: number): void {
    this.text(this.plusEl, text);
    this.plus = { age: 0, x: clamp(x, 60, this.W - 60), y: clamp(y, this.topZone + 74, this.H - 150) };
    this.plusEl.classList.remove('off');
  }
  flashNow(a: number): void {
    if (!this.calm) this.flash = Math.max(this.flash, a);
  }

  // ---------------------------------------------------------------- gift screen

  showGifts(offer: readonly string[], order: readonly string[], o: { head: string; next: string }): void {
    const own: Record<string, number> = {};
    for (const id of order) own[id] = (own[id] ?? 0) + 1;
    this.text(this.giftHead, o.head);
    this.text(this.giftGoal, o.next);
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
      el('img', 'icon', txt).src = this.art.icon(id);
      const name = el('span', '', txt);
      for (const w of giftText(id).split(' ')) {
        el('b', '', name).textContent = w;
        name.append(' ');
      }
      // a card that makes the team stronger says so: everything is worth twice as much again
      const after = teamMult({ ...own, [id]: (own[id] ?? 0) + 1 });
      const p = el('div', after > teamMult(own) ? 'pair up' : 'pair', b);
      el('img', '', p).src = this.art.face(teamIdOf(id), JOY);
      if (after > teamMult(own)) p.append(`なかま ×${after}`);
      this.films.push({ c: cv.getContext('2d')!, id, w: 0, h: 0, dpr: 1 });
      b.addEventListener('click', () => {
        if (this.cards.classList.contains('done')) return;
        this.cards.classList.add('done');
        b.classList.add('pick');
        this.hooks.pick(i);
      });
    });
    this.gifts.classList.remove('off');
    this.hud.classList.add('quiet');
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
    this.films.forEach((f, i) => {
      if (!f.w) return;
      f.c.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
      this.art.demo(f.c, f.id, f.w, f.h, this.calm ? 1.7 : this.t + i * 0.5);
    });
  }
  hideGifts(): void {
    this.hud.classList.remove('quiet');
    this.gifts.classList.add('off');
    this.films = [];
  }
  get giftsOpen(): boolean {
    return this.films.length > 0;
  }

  // ---------------------------------------------------------------- sheets

  private openSheet(html: string, button: string): void {
    this.closeSheet();
    const s = (this.sheet = el('div', 'k-sheet', this.root));
    s.innerHTML = html;
    const b = el('button', 'k-go', s);
    b.type = 'button';
    b.innerHTML = button;
    b.addEventListener('click', () => this.hooks.again());
  }
  closeSheet(): void {
    this.sheet?.remove();
    this.sheet = null;
  }
  get sheetOpen(): boolean {
    return !!this.sheet;
  }
  /** Missed the goal, but there is another try at this island. */
  showMiss(short_: number, share: number): void {
    this.openSheet(`<div class="head">${share > 0.7 ? 'おしい！' : 'もう ちょっと！'}</div><div class="near">めあてまで あと</div><div class="big">${full(short_)}</div><div class="meter"><i style="transform:scaleX(${clamp(share, 0.02, 1).toFixed(3)})"></i></div>`, 'もういちど！');
  }
  showResult(o: { win: boolean; score: number; best: number; isBest: boolean; team: readonly string[]; island: number; short: number; share: number }): void {
    const near = o.win ? '' : `<div class="near">しま ${o.island} の めあてまで あと ${short(o.short)}</div><div class="meter"><i style="transform:scaleX(${clamp(o.share, 0.02, 1).toFixed(3)})"></i></div>`;
    const team = o.team.map((id) => `<img alt="${giftText(id)}" src="${this.art.icon(id)}">`).join('');
    this.openSheet(
      `<div class="head">${o.win ? 'おうさまの おまつり！' : 'おうさまも にっこり！'}</div><div class="big">${full(o.score)}</div>` +
        `<div class="best${o.isBest ? ' new' : ''}">${o.isBest ? 'しんきろく！' : `さいこう ${full(o.best)}`}</div>${near}<div class="team">${team}</div>`,
      'もういちど',
    );
    const big = this.sheet!.querySelector<HTMLElement>('.big')!;
    if (big.scrollWidth > big.clientWidth) big.style.fontSize = `${Math.floor((42 * big.clientWidth) / big.scrollWidth) - 1}px`;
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
    const big = g ? full(guessed) : full(this.shown);
    this.text(this.score, big);
    this.score.classList.toggle('guess', !!g);
    this.score.classList.toggle('win', !!g && guessed >= this.goal);
    this.score.classList.toggle('met', !g && this.customLine === null && this.shown >= this.goal);
    const push = g ? 1.06 : 1 + clamp((this.real - this.shown) / (this.real + 1), 0, 1) * 0.24, fit = Math.min(1, (this.W - 24) / (big.length * 25));
    this.style(this.score, `scale(${(push * fit).toFixed(3)})`);
    const share = clamp(this.shown / this.goal, 0, 1);
    this.style(this.fill, `scaleX(${share.toFixed(3)})`);
    this.style(this.ghost, `scaleX(${(g ? clamp(guessed / this.goal, 0, 1) : 0).toFixed(3)})`);
    this.bar.classList.toggle('full', share >= 1 || (!!g && guessed >= this.goal));
    const t = g ?? this.now;
    this.sum.classList.toggle('plate', this.plate !== null);
    this.html(this.sum, this.plate ?? this.customLine ?? `てん ${full(t.bank)} × <em>✿</em>${t.sum}`);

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
    if (this.flash > 0 || this.last.get(this.flashEl)) {
      this.flash = Math.max(0, this.flash - dt * 3.2);
      const s = this.flash > 0 ? this.flash.toFixed(2) : '';
      this.last.set(this.flashEl, s);
      this.flashEl.style.opacity = s || '0';
    }
    if (this.films.length && !this.calm) this.drawFilms();
  }
  private style(e: HTMLElement, transform: string): void {
    if (e.style.transform !== transform) e.style.transform = transform;
  }
  get safe(): number {
    return this.safeTop;
  }
  get values(): { shown: number; real: number; guess: number | null; word: string | null } {
    return { shown: this.shown, real: this.real, guess: this.guess ? this.guess.bank * this.guess.sum : null, word: this.word?.text ?? null };
  }
}
