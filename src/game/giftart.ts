/**
 * Pictures of the 31 gifts: a still icon for the team shelf and a tiny moving picture for the
 * card, where the real creatures do what the gift does. Drawn with the portraits of the cast.
 */
import { JOY, SPECIES, WOW, CALM } from '../art/cast';
import { EXTRA, type ExtraName, type Portraits } from '../art/portraits';
import { GIFT } from '../sim/core';
import { giftColor, giftSign } from './gifts';

type Ctx = CanvasRenderingContext2D;
const INK = '#3b2470';
const FONT = '"Hiragino Maru Gothic ProN", "M PLUS Rounded 1c", ui-rounded, sans-serif';
const cl = (x: number, a = 0, b = 1): number => Math.max(a, Math.min(b, x));
const out = (x: number): number => 1 - (1 - cl(x)) ** 3;
/** 0 before `a`, 1 after `b`. */
const seg = (t: number, a: number, b: number): number => cl((t - a) / (b - a));
const spring = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.exp(-x * 6) * Math.cos(x * 11));

/** Width of the picture being drawn; words stay inside it. */
let edge = 0;
function word(c: Ctx, s: string, x: number, y: number, size: number, fill = '#fff36b', line = INK): void {
  if (size < 1) return;
  c.font = `900 ${size}px ${FONT}`;
  // never cut off at the side of a card
  const half = c.measureText(s).width / 2 + size * 0.15;
  if (edge) x = Math.max(half + 2, Math.min(edge - half - 2, x));
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.strokeStyle = line;
  c.lineWidth = size * 0.3;
  c.strokeText(s, x, y);
  c.fillStyle = fill;
  c.fillText(s, x, y);
}
function star(c: Ctx, x: number, y: number, r: number, fill = '#ffd21f', rot = 0): void {
  if (r <= 0) return;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * Math.PI * 2 - Math.PI / 2, q = i % 2 ? r * 0.5 : r;
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  c.closePath();
  c.lineJoin = 'round';
  c.lineWidth = r * 0.36;
  c.strokeStyle = '#fff';
  c.stroke();
  c.fillStyle = fill;
  c.fill();
}
function petal(c: Ctx, x: number, y: number, r: number, rot: number, fill = '#ff5fa8'): void {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.beginPath();
  c.ellipse(0, 0, r * 0.62, r, 0, 0, 7);
  c.fillStyle = fill;
  c.strokeStyle = '#fff';
  c.lineWidth = r * 0.24;
  c.stroke();
  c.fill();
  c.restore();
}
function rays(c: Ctx, x: number, y: number, r: number, color: string, rot = 0): void {
  c.fillStyle = color;
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * Math.PI * 2;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a - 0.14) * r, y + Math.sin(a - 0.14) * r);
    c.lineTo(x + Math.cos(a + 0.14) * r, y + Math.sin(a + 0.14) * r);
    c.fill();
  }
}
function links(c: Ctx, x: number, y: number, r: number, n: number): void {
  for (const [w, col] of [[0.62, INK], [0.32, '#ffd21f']] as const) {
    c.lineWidth = r * w;
    c.strokeStyle = col;
    for (let i = 0; i < n; i++) {
      c.beginPath();
      c.ellipse(x + (i - (n - 1) / 2) * r * 1.35, y + (i % 2 ? -1 : 1) * r * 0.16, r * 0.82, r * 0.6, -0.5, 0, 7);
      c.stroke();
    }
  }
}
function pad(c: Ctx, x: number, y: number, w: number, gold = false): void {
  c.fillStyle = gold ? '#ffd84a' : '#ffffff';
  c.beginPath();
  for (const [dx, dy, r] of [[-0.3, 0.02, 0.17], [0, -0.03, 0.23], [0.3, 0.02, 0.17]] as const) {
    c.moveTo(x + dx * w + r * w, y + dy * w);
    c.arc(x + dx * w, y + dy * w, r * w, 0, 7);
  }
  c.fill();
}

export class GiftArt {
  private readonly p: Portraits;
  private readonly icons = new Map<string, string>();
  private readonly pixels: () => number;
  constructor(portraits: Portraits) {
    this.p = portraits;
    this.pixels = () => Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)));
  }

  /** The icon as an image address, made once per gift. */
  icon(id: string): string {
    let url = this.icons.get(id);
    if (!url) {
      const s = 48 * this.pixels(), cv = document.createElement('canvas');
      cv.width = cv.height = s;
      const c = cv.getContext('2d')!;
      c.scale(s / 64, s / 64);
      this.drawIcon(c, id);
      this.icons.set(id, (url = cv.toDataURL()));
      cv.width = 0;
    }
    return url;
  }
  /** One head as an image, for the favourite of the island and the result card. */
  face(v: number, mood: number, size = 48): string {
    const key = `face${v}-${mood}`;
    let url = this.icons.get(key);
    if (!url) {
      const s = size * this.pixels(), cv = document.createElement('canvas');
      cv.width = cv.height = s;
      this.p.head(cv.getContext('2d')!, v, mood, s / 2, s / 2, s * 1.04);
      this.icons.set(key, (url = cv.toDataURL()));
      cv.width = 0;
    }
    return url;
  }

  /** 64 x 64, a round tile in the gift's colour with one clear picture. */
  drawIcon(c: Ctx, id: string): void {
    edge = 0;
    const [a, b] = giftColor(id), g = GIFT[id]!, sign = giftSign(id);
    const bg = c.createLinearGradient(0, 0, 0, 64);
    const light = g.sp >= 0;
    bg.addColorStop(0, light ? '#fffdf2' : a);
    bg.addColorStop(1, light ? a : b);
    c.fillStyle = bg;
    c.beginPath();
    c.roundRect(2, 2, 60, 60, 17);
    c.fill();
    c.save();
    c.clip();
    this.motif(c, id, g.cat, g.sp);
    c.restore();
    c.lineWidth = 3.5;
    c.strokeStyle = '#fff';
    c.beginPath();
    c.roundRect(2, 2, 60, 60, 17);
    c.stroke();
    if (sign && g.cat !== 'more') word(c, sign, sign.length > 2 ? 43 : 47, 51, sign.length > 2 ? 18 : 21, '#fff36b');
  }
  private motif(c: Ctx, id: string, cat: string, sp: number): void {
    const p = this.p, H = (v: number, x: number, y: number, s: number, m = JOY, r = 0): void => p.head(c, v, m, x, y, s, r);
    const E = (n: ExtraName, x: number, y: number, s: number): void => p.extra(c, n, x, y, s);
    if (cat === 'power') {
      rays(c, 32, 32, 46, 'rgba(255,255,255,.75)', 0.2);
      H(sp, 30, 28, 62);
      return;
    }
    if (cat === 'more') {
      H(sp, 17, 21, 34, CALM);
      H(sp, 47, 21, 34, CALM);
      H(sp, 32, 40, 46);
      return;
    }
    switch (id) {
      case 'p0': H(sp, 25, 25, 48); petal(c, 48, 20, 9, 0.6); petal(c, 53, 40, 9, 1.4, '#ff86c0'); petal(c, 38, 52, 9, 2.3); break;
      case 'p1': H(sp, 24, 24, 48); links(c, 40, 16, 8, 2); break;
      case 'p2': for (const [x, y, s] of [[13, 16, 28], [49, 16, 28], [13, 40, 28], [31, 28, 40]] as const) H(sp, x, y, s); break;
      case 'p3': H(sp, 18, 24, 40); H(sp, 46, 24, 40); H(sp, 23, 45, 32); break;
      case 'p4': H(sp, 30, 38, 48); E('crown', 30, 17, 44); break;
      case 'p5': for (let i = 0; i < 6; i++) H(sp, 32 + Math.cos(i * 1.047) * 22, 32 + Math.sin(i * 1.047) * 22, 25, CALM); H(sp, 32, 31, 36, WOW); break;
      case 'f0': E('flower1', 27, 28, 58); break;
      case 'f1': E('flower3', 26, 27, 62); break;
      case 'f2': petal(c, 24, 27, 17, -0.45); petal(c, 42, 27, 17, 0.45, '#ff86c0'); break;
      case 'f3': E('flower20', 30, 29, 66); break;
      case 'f4':
        E('flower5', 21, 34, 42);
        c.strokeStyle = '#fff'; c.lineWidth = 5; c.lineCap = 'round';
        c.beginPath(); c.arc(38, 26, 15, -2.4, -0.2); c.stroke();
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(60, 22); c.lineTo(45, 23); c.lineTo(54, 34); c.fill();
        petal(c, 48, 46, 8, 0.4); petal(c, 38, 52, 8, 1.6, '#ff86c0');
        break;
      case 'f5': E('flower5', 20, 24, 44); H(5, 45, 26, 36); star(c, 32, 11, 6); break;
      case 'f6': rays(c, 32, 30, 46, 'rgba(255,246,140,.95)', 0.1); E('flower5', 32, 31, 62); star(c, 11, 14, 6, '#fff36b'); star(c, 53, 16, 7, '#fff36b'); break;
      case 't0': pad(c, 30, 45, 56, true); H(0, 30, 28, 46); break;
      case 't1': links(c, 32, 24, 13, 3); break;
      case 't2': for (let i = 0; i < 5; i++) H(3, 30 + Math.cos(i * 1.257 - 1.57) * 17, 28 + Math.sin(i * 1.257 - 1.57) * 16, 28); break;
      case 't3':
        c.strokeStyle = '#fff'; c.lineWidth = 5; c.lineCap = 'round';
        for (const [x, y, l] of [[8, 50, 16], [14, 58, 14], [6, 38, 12]] as const) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + l, y - l * 0.8); c.stroke(); }
        H(2, 34, 24, 46, JOY, -0.3); word(c, '1', 13, 14, 20, '#ffffff', '#e2407c');
        break;
      case 't4': c.globalAlpha = 0.5; H(4, 14, 27, 36); H(4, 48, 27, 36); c.globalAlpha = 1; H(4, 31, 28, 46); break;
      default: rays(c, 32, 32, 46, 'rgba(255,255,255,.6)', 0.1); star(c, 29, 27, 21);
    }
  }

  // ---------------------------------------------------------------- the moving picture

  /** `t` in seconds; the picture is `w` x `h` and repeats every 2.6 s. */
  demo(c: Ctx, id: string, w: number, h: number, t: number): void {
    const g = GIFT[id]!, u = (t % 2.6) / 2.6, y = h * 0.6, s = h * 0.78, sp = g.sp < 0 ? 0 : g.sp;
    const [a] = giftColor(id), sign = giftSign(id);
    c.clearRect(0, 0, w, h);
    edge = w;
    // the lawn
    c.fillStyle = 'rgba(255,255,255,.35)';
    c.beginPath();
    c.ellipse(w / 2, h * 0.93, w * 0.46, h * 0.2, 0, 0, 7);
    c.fill();
    const X = (i: number, n: number): number => w / 2 + (i - (n - 1) / 2) * Math.min(s * 0.72, (w - s * 0.5) / n);
    const row = (kinds: readonly number[], pop: number, size = s): void => {
      kinds.forEach((v, i) => this.hopper(c, v, X(i, kinds.length), y, size, u, pop, i));
    };
    const gain = (from: string, to: string, at: number): void => {
      const p = seg(u, at, at + 0.1);
      if (u < at) return;
      if (p < 1) word(c, from, w / 2, y - h * 0.1, h * 0.3 * out(p * 2), '#ffffff');
      else word(c, to, w / 2, y - h * 0.12, h * (0.34 + 0.26 * spring(seg(u, at + 0.1, at + 0.3))) * (1 - seg(u, 0.95, 1)), '#fff36b', '#d4145a');
    };
    const flower = (x: number, n: ExtraName, size: number): void => this.p.extra(c, n, x, y - h * 0.02, size);

    if (g.cat === 'power') { row([sp, sp, sp], 0.38); gain('+10', sign, 0.42); return; }
    if (g.cat === 'more') {
      const base = [(sp + 2) % 6, (sp + 4) % 6, (sp + 1) % 6];
      base.forEach((v, i) => {
        const at = 0.2 + i * 0.17, q = seg(u, at, at + 0.13), x = X(i, 3);
        pad(c, x, h * 0.9, s * 0.8, true);
        if (q < 1) this.p.head(c, v, CALM, x, y - q * h, s * (1 - q * 0.4));
        if (q > 0) this.p.head(c, sp, JOY, x, y - (1 - spring(q)) * h * 0.9, s);
      });
      return;
    }
    switch (id) {
      case 'p0': case 'f2': {
        const fx = w * 0.78, n = id === 'f2' ? 4 : 3, kinds = id === 'f2' ? [0, 0, 0] : [sp, sp];
        kinds.forEach((v, i) => this.hopper(c, v, w * (0.14 + i * 0.19), y, s * 0.86, u, 0.3, i));
        flower(fx, u < 0.66 ? 'flower1' : id === 'f2' ? 'flower9' : 'flower5', h * (1.05 + 0.25 * Math.sin(seg(u, 0.64, 0.8) * Math.PI)));
        for (let i = 0; i < n; i++) { const q = seg(u, 0.36 + i * 0.05, 0.62 + i * 0.03); if (q > 0 && q < 1) petal(c, w * 0.3 + (fx - w * 0.3) * q, y - Math.sin(q * Math.PI) * h * (0.4 + (i % 2) * 0.2), h * 0.11, q * 7 + i, i % 2 ? '#ff86c0' : '#ff5fa8'); }
        if (id === 'f2' && u > 0.68) word(c, '+2', fx, h * 0.24, h * 0.36 * spring(seg(u, 0.68, 0.82)) * (1 - seg(u, 0.95, 1)));
        return;
      }
      case 'p1': case 't1': {
        const v = id === 'p1' ? 1 : 3;
        [5, 5, 5].forEach((k, i) => this.hopper(c, k, w * (0.1 + i * 0.13), y, s * 0.78, u, 0.2, i));
        for (let i = 0; i < 3; i++) this.hopper(c, u < 0.34 ? (v + 5) % 6 : v, w * (0.56 + i * 0.16), y - Math.sin(seg(u, 0.24, 0.4) * Math.PI) * h * 0.2, s * 0.86, u, 0.56, i);
        if (u > 0.6) word(c, sign, w * 0.72, y - h * 0.1, h * 0.58 * spring(seg(u, 0.6, 0.76)) * (1 - seg(u, 0.95, 1)), '#fff36b', '#d4145a');
        if (u > 0.24 && u < 0.5) links(c, w * 0.46, h * 0.24, h * 0.13 * spring(seg(u, 0.24, 0.36)), 3);
        return;
      }
      case 'p2': case 't0':
        if (id === 'p2') { [2, 2, 2, 2, 2].forEach((v, i) => this.hopper(c, v, w * 0.13 + i * w * 0.125, y, s * 0.68, u, 0.3, i)); }
        else for (let i = 0; i < 3; i++) { pad(c, w * (0.13 + i * 0.2), h * 0.9, s * 0.7); this.p.head(c, [4, 1, 3][i]!, CALM, w * (0.13 + i * 0.2), y + Math.sin(t * 4 + i) * 2, s * 0.76); }
        pad(c, w * 0.84, h * 0.9, s * 0.9, true);
        if (u > 0.42) this.p.head(c, 0, JOY, w * 0.84, y - (1 - spring(seg(u, 0.42, 0.62))) * h, s * 0.92);
        if (u > 0.55) word(c, '+1', w * 0.84, h * 0.22, h * 0.42 * spring(seg(u, 0.55, 0.7)));
        return;
      case 'p3': row([3, 3, 3, 3], 0.4, s * 0.9); gain('×1', sign, 0.44); return;
      case 't2': row([1, 1, 1, 1, 1], 0.4, s * 0.82); gain('×1', sign, 0.44); return;
      case 't5': row([0, 4, 2], 2); star(c, w / 2, h * 0.34, h * 0.3 * spring(seg(u, 0.25, 0.5)) * (1 - seg(u, 0.92, 1)), '#ffd21f', Math.sin(t * 3) * 0.2); if (u > 0.36) word(c, sign, w / 2, h * 0.36, h * 0.44 * spring(seg(u, 0.36, 0.56)) * (1 - seg(u, 0.92, 1)), '#ffffff', '#d4145a'); return;
      case 'p4': {
        const grow = [0.22, 0.4, 0.58].reduce((q, at) => q + spring(seg(u, at + 0.12, at + 0.26)), 0);
        [0.22, 0.4, 0.58].forEach((at, i) => { const q = seg(u, at, at + 0.16); if (q < 1) this.p.head(c, 4, JOY, w * (0.1 + i * 0.16) + (w * 0.8 - w * (0.1 + i * 0.16)) * q, y - Math.sin(q * Math.PI) * h * 0.4, s * 0.72 * (1 - q * 0.6)); });
        const k = s * (0.72 + grow * 0.16);
        this.p.head(c, 5, JOY, w * 0.8, y + h * 0.1, k);
        this.p.extra(c, 'crown', w * 0.8, y + h * 0.1 - k * 0.4, k * 0.9);
        return;
      }
      case 'p5': {
        const turned = seg(u, 0.4, 0.5), kinds = [0, 2, 5, 3, 1];
        kinds.forEach((v, i) => {
          const q = i === 2 ? 0 : seg(u, 0.36 + Math.abs(i - 2) * 0.08, 0.52 + Math.abs(i - 2) * 0.08);
          this.p.head(c, q > 0.5 ? 5 : v, i === 2 || q > 0.5 ? JOY : CALM, X(i, 5), y - Math.sin(q * Math.PI) * h * 0.24, s * (i === 2 ? 0.86 + Math.sin(turned * Math.PI) * 0.25 : 0.76), q * 6.28);
        });
        return;
      }
      case 'f0': flower(w * 0.2, 'flower3', h * 0.9); flower(w * 0.8, 'flower3', h * 0.9); flower(w * 0.5, 'flower1', h * 1.15 * spring(seg(u, 0.25, 0.5))); if (u > 0.45) word(c, '+1', w * 0.62, h * 0.24, h * 0.4 * spring(seg(u, 0.45, 0.6))); return;
      case 'f1': flower(w * 0.3, 'flower1', h * 1.05 * (1 - seg(u, 0.35, 0.45) * 0.2)); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(w * 0.46, y - 9); c.lineTo(w * 0.56, y); c.lineTo(w * 0.46, y + 9); c.fill(); flower(w * 0.72, 'flower3', h * 1.25 * spring(seg(u, 0.3, 0.52))); return;
      case 'f3': flower(w / 2, u < 0.36 ? 'flower5' : u < 0.58 ? 'flower9' : 'flower20', h * (1 + seg(u, 0.1, 0.7) * 0.42)); if (u > 0.6) word(c, sign, w * 0.78, h * 0.4, h * 0.5 * spring(seg(u, 0.6, 0.75))); return;
      case 'f4': {
        const q = seg(u, 0.3, 0.7);
        c.fillStyle = a; c.beginPath(); c.ellipse(w * 0.2, h * 0.86, w * 0.17, h * 0.12, 0, 0, 7); c.ellipse(w * 0.8, h * 0.86, w * 0.17, h * 0.12, 0, 0, 7); c.fill();
        this.p.extra(c, 'flower9', w * (0.2 + 0.6 * q), y - Math.sin(q * Math.PI) * h * 0.4, h, q * 6.28);
        return;
      }
      case 'f5': flower(w * 0.24, 'flower5', h * 1.1); [5, 5, 5].forEach((v, i) => this.hopper(c, v, w * (0.5 + i * 0.17), y, s * 0.86, u, 0.4, i)); if (u > 0.46) word(c, sign, w * 0.66, y - h * 0.1, h * 0.58 * spring(seg(u, 0.46, 0.62)) * (1 - seg(u, 0.95, 1)), '#fff36b', '#d4145a'); return;
      case 'f6': {
        const open = u > 0.45;
        if (open) rays(c, w / 2, y - h * 0.06, h * 0.8 * out(seg(u, 0.45, 0.6)), 'rgba(255,246,140,.95)', t);
        flower(w / 2, open ? 'flower5' : 'flower3', h * (open ? 0.9 + 0.4 * spring(seg(u, 0.45, 0.65)) : 0.95 + Math.sin(t * 9) * 0.03));
        for (const [i, x] of [0.14, 0.86].entries()) this.p.head(c, i ? 2 : 1, open ? JOY : CALM, w * x, y - (open ? Math.abs(Math.sin(t * 8 + i)) * h * 0.14 : 0), s * 0.8);
        return;
      }
      case 't3': {
        const q = seg(u, 0.12, 0.36);
        [1, 5, 1].forEach((v, i) => { if (i !== 1 || q < 1) this.p.head(c, v, q >= 1 ? JOY : CALM, X(i, 3), y, s * 0.84); });
        this.p.head(c, 2, JOY, w * 0.05 + (w * 0.45) * q, h * 1.1 - Math.sin(q * Math.PI * 0.72) * h * 0.95 + q * h * 0.1, s, q * 12.57);
        if (u > 0.4) word(c, sign, w / 2, h * 0.32, h * 0.62 * spring(seg(u, 0.4, 0.58)) * (1 - seg(u, 0.95, 1)), '#fff36b', '#d4145a');
        return;
      }
      case 't4': {
        const q = spring(seg(u, 0.3, 0.55));
        c.globalAlpha = 0.6;
        if (q > 0) for (const d of [-1, 1]) this.p.head(c, 4, JOY, w / 2 + d * s * 0.8 * q, y, s * 0.84);
        c.globalAlpha = 1;
        this.p.head(c, 4, JOY, w / 2, y - (1 - out(seg(u, 0, 0.24))) * h, s);
        if (u > 0.5) word(c, sign, w / 2, h * 0.2, h * 0.4 * spring(seg(u, 0.5, 0.65)));
        return;
      }
      default: row([sp, sp, sp], 0.4);
    }
  }
  /** One creature that hops, swells and leaps away at `pop`. */
  private hopper(c: Ctx, v: number, x: number, y: number, s: number, u: number, pop: number, i: number): void {
    if (u < pop) {
      const near = seg(u, pop - 0.08, pop), hop = Math.abs(Math.sin((u * 9 + i * 0.2) * Math.PI)) * s * 0.12 * (1 - near);
      this.p.head(c, v, u > pop - 0.2 ? JOY : CALM, x, y - hop, s * (1 + near * 0.18));
      return;
    }
    const q = seg(u, pop, pop + 0.26);
    if (q < 1) {
      this.p.head(c, v, JOY, x + (i - 1) * s * 0.6 * q, y - Math.sin(q * 2.2) * s * 0.9, s * (1.15 - q), q * 5 * (i % 2 ? 1 : -1));
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + i;
        c.fillStyle = k % 2 ? SPECIES[v]!.body : '#fff36b';
        c.beginPath();
        c.arc(x + Math.cos(a) * s * 0.7 * out(q), y + Math.sin(a) * s * 0.5 * out(q), s * 0.07 * (1 - q), 0, 7);
        c.fill();
      }
    }
  }
}
export { EXTRA };
