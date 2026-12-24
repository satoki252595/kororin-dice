/** ずかん: what was collected. Clothes are put on here; everything else is only for looking at. */
import { itemName } from '../art/accessories';
import { SPECIES } from '../art/cast';
import { THEMES } from '../art/world';
import { GIFTS, teamIdOf } from '../sim/core';
import { bar, button, el } from './dom';
import { giftText, spoken } from './gifts';
import type { Pics } from './pics';
import { goalOf, ITEM_IDS, nextOf, type SaveData } from './progress';

export type Tab = 'wear' | 'gifts' | 'lands' | 'cast';
const TABS: readonly [Tab, string][] = [['wear', 'きせかえ'], ['gifts', 'おくりもの'], ['lands', 'しま'], ['cast', 'なかま']];

/** A line that may break between its parts, but never inside one. */
const parts = (s: string): string => s.split(' ').map((p) => `<span>${p}</span>`).join(' ');

export interface BookHost {
  readonly save: SaveData;
  readonly pics: Pics;
  icon(gift: string): string;
  /** The clothes changed. */
  dressed(): void;
  closed(): void;
}

/** The animal the book opens on: the first one that wears something. */
export const whoFirst = (wear: readonly string[]): number => Math.max(0, wear.findIndex(Boolean));

export class Book {
  readonly el = el('div', 'k-book');
  private readonly host: BookHost;
  private readonly count: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly body: HTMLElement;
  private readonly foot: HTMLElement;
  private tab: Tab;
  private who = 0;
  /** Item whose rule is shown at the bottom. */
  private at: string | null = null;

  constructor(host: BookHost, tab: Tab = 'wear') {
    this.host = host;
    this.tab = tab;
    this.el.addEventListener('click', (e) => e.stopPropagation());
    const top = el('div', 'top', this.el);
    button('k-round', top, 'もどる', () => {
      host.save.fresh = [];
      this.el.remove();
      host.closed();
    });
    el('h2', '', top, 'ずかん');
    this.count = el('span', 'count', top);
    this.tabs = el('div', 'tabs', this.el);
    this.body = el('div', 'body', this.el);
    this.foot = el('div', 'foot', this.el);
    this.who = whoFirst(host.save.wear);
    this.render();
  }
  render(): void {
    const { tabs, body } = this, keep = body.querySelector('.grid')?.scrollTop ?? 0;
    tabs.textContent = body.textContent = '';
    for (const [id, name] of TABS) {
      const b = button(id === this.tab ? 'on' : '', tabs, name, () => {
        this.tab = id;
        this.render();
      });
      b.dataset.tab = id;
    }
    body.className = `body ${this.tab}`;
    this.foot.style.display = '';
    this[this.tab]();
    this.host.pics.fill(body); // the cells are there at once, a picture that is not ready comes later
    const g = body.querySelector('.grid');
    if (g) g.scrollTop = keep;
  }
  private note(html: string): void {
    this.foot.innerHTML = html;
    this.foot.style.display = html ? '' : 'none';
  }
  private wear(): void {
    const { save: d } = this.host, { body, who } = this;
    this.count.textContent = `${d.got.length} / ${ITEM_IDS.length}`;
    const pick = el('div', 'who', body);
    SPECIES.forEach((s, v) => {
      const b = button(v === who ? 'on' : '', pick, `<img alt="${s.name}" data-pic="faces:${v}">`, () => {
        this.who = v;
        this.render();
      });
      b.setAttribute('aria-pressed', String(v === who));
    });
    const grid = el('div', 'grid', body);
    for (const id of ITEM_IDS) {
      const has = d.got.includes(id), on = d.wear[who] === id;
      const b = button(`cell${has ? '' : ' lock'}${on ? ' on' : ''}`, grid, `<img alt="" data-pic="items:${who}:${id}"><span>${has ? itemName(id) : '？？？'}</span>${d.fresh.includes(id) ? '<b class="k-new">NEW</b>' : ''}`, () => {
        this.at = id;
        if (has) {
          d.wear[who] = on ? '' : id;
          d.fresh = d.fresh.filter((f) => f !== id);
          this.host.dressed();
        }
        this.render();
      });
      b.dataset.item = id;
    }
    // the rule of what was tapped, else of the one that is nearest
    const next = nextOf({ ...d, done: Math.max(6, d.done), stake: 99 }, 0), id = this.at && !d.got.includes(this.at) ? this.at : next?.kind === 'item' ? next.id : null;
    if (!id) return this.note('ぜんぶ あつまった！');
    const g = goalOf(d, id);
    this.note(`<div>「${itemName(id)}」は ${g.words}</div>${bar(g.share)}`);
  }
  private gifts(): void {
    const { save: d } = this.host, grid = el('div', 'grid six', this.body);
    this.count.textContent = `${d.taken.length} / ${GIFTS.length}`;
    for (const g of [...GIFTS].sort((a, b) => teamIdOf(a.id) - teamIdOf(b.id))) {
      const has = d.taken.includes(g.id), seen = has || d.seen.includes(g.id);
      button(`cell${has ? '' : seen ? ' seen' : ' lock'}`, grid, seen ? `<img alt="${giftText(g.id)}" src="${this.host.icon(g.id)}">` : '？', () => this.note(seen ? giftText(g.id) : 'まだ みて いない おくりもの'));
    }
    this.note('おくりものを タップすると なまえが でるよ');
  }
  private lands(): void {
    const { save: d } = this.host, grid = el('div', 'grid two', this.body);
    this.count.textContent = '';
    THEMES.slice(0, 5).forEach((t, i) => {
      const best = d.lands[t.id];
      el('div', `cell${best ? '' : ' lock'}`, grid, `<img alt="" data-pic="lands:${i}"><span>${best ? t.name : '？？？'}</span><em>${best ? parts(spoken(best)) : '−'}</em>`);
    });
    el('div', `cell${d.wins ? '' : ' lock'}`, grid, `<img alt="" data-pic="lands:5"><span>${d.wins ? THEMES[5]!.name : '？？？'}</span><em>${parts(`おまつり ${d.wins}かい`)}</em>`);
    const n = d.stamps.length;
    this.note(`<div>きょうの しま スタンプ ${n}こ</div><div class="stamps">${d.stamps.slice(-9).map((s) => `<i>${Number(s.slice(5, 7))}/${Number(s.slice(8))}</i>`).join('') || '<span>きょうの しまを さいごまで あそぶと もらえる</span>'}</div>`);
  }
  private cast(): void {
    const { save: d } = this.host;
    this.count.textContent = '';
    SPECIES.forEach((s, v) => {
      el('div', 'line', this.body, `<img alt="" data-pic="faces:${v}"><b>${s.name}</b><div><small>はじけた</small>${d.pops[v]!.toLocaleString('en-US')}</div><div><small>れんさ</small>${d.chain[v]}</div><div><small>リーダー</small>${d.led[v]}しょう</div>`);
    });
    this.note(`<div>きんの サイコロ ${d.gold}こ　しま ${d.isles}こ クリア</div>`);
  }
}
