/**
 * Home, for a player who has finished a run: the island of the day, the leader and the flag for a
 * run of one's own, and the picture book. It lies in the start gate, or over the title of the stage.
 */
import { SPECIES } from '../art/cast';
import { LEADERS, STAKES } from '../sim/core';
import { button, el, flagPic } from './dom';
import { spoken } from './gifts';
import type { Pics } from './pics';
import { type Daily, dailyOf, LEADER_IDS, leaderName, openLeaders, type SaveData } from './progress';

export type Start = 'resume' | 'new' | 'day';
export interface HomeHost {
  readonly save: SaveData;
  readonly pics: Pics;
  today(): Daily;
  play(how: Start): void;
  book(): void;
  write(): void;
}

export class Home {
  readonly el = el('div', 'k-home');
  readonly panel: HTMLDivElement;
  private readonly host: HomeHost;
  /** What is said under the leaders; null = the rule of the chosen one. */
  private say: string | null = null;
  /** A saved run is offered first; `はじめから` opens the choices for a new one. */
  private anew = false;
  /** The line about a newly opened flag stands until the player leaves the home or moves the flag. */
  private risen = false;

  constructor(host: HomeHost) {
    this.host = host;
    // in the start gate only the buttons that start a run may reach the gate
    this.el.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('[data-play]')) e.stopPropagation();
    });
    const book = button('k-round k-bookbtn', this.el, 'ずかん', () => host.book());
    if (host.save.fresh.length) el('b', 'k-new', book, 'NEW');
    this.panel = el('div', 'panel', this.el);
    this.render();
  }
  private go(cls: string, parent: HTMLElement, html: string, how: Start): void {
    button(cls, parent, html, () => this.host.play(how)).dataset.play = how;
  }
  /** Back from the picture book. */
  dressed(): void {
    this.el.querySelector('.k-bookbtn .k-new')?.remove();
    this.render();
  }
  render(): void {
    const { host, panel } = this, d = host.save;
    // an island begun yesterday can still be finished, and is shown as what it is
    const t = d.dayRun?.day ? dailyOf(new Date(`${d.dayRun.day}T12:00:00`)) : host.today();
    panel.textContent = '';

    const day = el('div', 'day', panel), left = el('div', 'txt', day), again = d.daily?.day === t.day ? d.daily.best : null;
    left.innerHTML = `<div class="date">${t.date}${d.stamps.length ? `<span>スタンプ ${d.stamps.length}こ</span>` : ''}</div><div class="name">きょうの しま${again === null ? '' : '<i>✓</i>'}</div>` +
      `<div class="rule">${again === null ? t.words : `さいこう ${spoken(again)}`}</div>`;
    this.go('k-btn pink', day, d.dayRun ? 'つづき' : 'あそぶ', 'day');

    const own = el('div', 'own', panel);
    const flag = d.run && !this.anew ? d.run.stake : d.flag, best = d.flags[flag] ?? 0;
    if (d.stake) el('div', 'best', own, `${flag ? `はた ${flag}` : 'はた なし'}：${best > 0 ? `さいこう ${spoken(best)}` : 'はじめて！'}`);
    else if (d.best > 0) el('div', 'best', own, `さいこう ${spoken(d.best)}`);
    if (d.run && !this.anew) {
      const r = d.run, parts = [r.leader && `${leaderName(r.leader)}が リーダー`, r.stake && `はた ${r.stake}`].filter(Boolean);
      if (parts.length) el('div', 'say', own, parts.join('　'));
      const row = el('div', 'row', own);
      button('k-btn white', row, 'はじめから', () => {
        this.anew = true;
        this.render();
      });
      this.go('k-btn blue wide', row, 'つづきから', 'resume');
      return;
    }
    const open = openLeaders(d), list = el('div', 'leaders', own);
    list.setAttribute('role', 'radiogroup');
    list.setAttribute('aria-label', 'リーダー');
    for (const id of ['', ...LEADER_IDS]) {
      const has = !id || open.includes(id), v = id ? LEADERS[id]!.sp : -1;
      const b = button(`${has ? '' : 'lock'}${id === d.leader ? ' on' : ''}`, list, id ? `<img alt="${SPECIES[v]!.name}" data-pic="faces:${v}">` : 'なし', () => {
        if (has) {
          d.leader = id;
          this.say = null;
          host.write();
        } else this.say = `あと ${LEADER_IDS.indexOf(id) + 1 - d.done}かい あそぶと くるよ`;
        this.render();
      });
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(id === d.leader));
      if (id) b.dataset.leader = id;
    }
    host.pics.fill(list);
    el('div', 'say', own, this.say ?? (d.leader ? `<b>${leaderName(d.leader)}</b> ${LEADERS[d.leader]!.words}` : 'リーダーを えらべるよ'));
    if (d.stake) {
      if (d.raised) {
        // the new flag was chosen for the player: said once, with the way back
        d.raised = false;
        host.write();
        this.risen = d.flag > 0 && d.flag === d.stake;
      }
      if (this.risen) el('div', 'risen', own, `あたらしい はた ${d.flag}！　− で もどせるよ`);
      const f = el('div', 'flags', own);
      const step = (by: number, sign: string, name: string): void => {
        const b = button('', f, sign, () => {
          d.flag = Math.max(0, Math.min(d.stake, d.flag + by));
          this.risen = false;
          host.write();
          this.render();
        });
        b.setAttribute('aria-label', name);
        b.disabled = d.flag + by < 0 || d.flag + by > d.stake;
      };
      step(-1, '−', 'はたを へらす');
      el('div', 'what', f, `${d.flag ? flagPic(d.flag) : ''}<span>${d.flag ? STAKES[d.flag - 1]!.words : 'はた なし'}</span>`);
      step(1, '+', 'はたを ふやす');
    }
    const row = el('div', 'row', own);
    if (this.anew) button('k-btn white', row, 'もどる', () => {
      this.anew = false;
      this.render();
    });
    this.go('k-btn blue wide', row, 'しまへ でかける', 'new');
  }
}
