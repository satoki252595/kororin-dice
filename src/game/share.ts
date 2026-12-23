/**
 * The picture of a run, to show to someone. No name of a person and no address stands on it, and
 * it goes nowhere by itself: the share sheet of the phone opens, and the player decides.
 */
import { button, el, stars } from './dom';
import type { View } from './view';

export interface Shot {
  title: string;
  line: string;
  score: string;
  cleared: number;
  king: number;
  leader: string | null;
}
const W = 1080, H = 1350, INK = '#3a1f86', FONT = '"Hiragino Maru Gothic ProN", "Hiragino Maru Gothic Pro", "M PLUS Rounded 1c", ui-rounded, sans-serif';

export function drawShot(view: View, o: Shot): HTMLCanvasElement {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!;
  cv.width = W;
  cv.height = H;
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1f86ff');
  sky.addColorStop(0.55, '#a9e4ff');
  sky.addColorStop(1, '#fff6d2');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,255,255,.28)';
  for (let i = 0; i < 14; i++) {
    c.save();
    c.translate(W / 2, 640);
    c.rotate((i * Math.PI) / 7 + 0.1);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(1100, -90);
    c.lineTo(1100, 90);
    c.fill();
    c.restore();
  }
  const isle = (y: number, fill: string): void => {
    c.fillStyle = fill;
    c.beginPath();
    c.ellipse(W / 2, y, 505, 205, 0, 0, 7);
    c.fill();
  };
  isle(975, '#7a4224');
  isle(945, '#c07a3c');
  isle(905, '#59b52c');
  isle(890, '#8fdc3f');
  const shade = (x: number, y: number, r: number): void => {
    c.fillStyle = 'rgba(30,80,20,.25)';
    c.beginPath();
    c.ellipse(x, y, r, r * 0.34, 0, 0, 7);
    c.fill();
  };
  const [king] = [view.heads([{ v: o.king, crown: true }], 1, 700)], rest = [0, 1, 2, 3, 4, 5].filter((v) => v !== o.king);
  shade(W / 2, 868, 215);
  c.drawImage(king!, W / 2 - 370, 232, 740, 740);
  const cast = view.heads(rest.map((v) => ({ v })), 5, 260);
  [[130, 915], [325, 990], [540, 1015], [755, 990], [950, 915]].forEach(([x, y], i) => {
    shade(x!, y! + 5, 82);
    c.drawImage(cast, i * 260, 0, 260, 260, x! - 130, y! - 208, 260, 260);
  });
  const text = (s: string, y: number, size: number, fill: string, line: string, w: number, wide = W - 90): void => {
    c.font = `900 ${size}px ${FONT}`;
    const fit = Math.min(1, wide / c.measureText(s).width);
    c.font = `900 ${Math.floor(size * fit)}px ${FONT}`;
    c.textAlign = 'center';
    c.lineJoin = 'round';
    c.lineWidth = size * w;
    c.strokeStyle = line;
    c.strokeText(s, W / 2, y);
    c.fillStyle = fill;
    c.fillText(s, W / 2, y);
  };
  text(o.title, 132, 100, '#ff5f98', '#fff', 0.3);
  text(o.line, 222, 54, '#fff', INK, 0.24);
  text(o.score, 1232, 118, '#ffd21f', INK, 0.24);
  text(`しま ${stars(o.cleared)}${o.leader ? `　リーダー ${o.leader}` : ''}`, 1310, 48, INK, '#fff', 0.24);
  return cv;
}

export class Share {
  private file: File | null = null;
  private url = '';
  private readonly parent: HTMLElement;
  constructor(parent: HTMLElement) {
    this.parent = parent;
  }
  clear(): void {
    if (this.url) URL.revokeObjectURL(this.url);
    this.file = null;
    this.url = '';
  }
  /** Made as soon as the result shows, so that a tap can open the share sheet without waiting. */
  prepare(cv: HTMLCanvasElement): void {
    this.clear();
    cv.toBlob((b) => {
      if (!b) return;
      this.file = new File([b], 'hanakoro.png', { type: 'image/png' });
      this.url = URL.createObjectURL(b);
    }, 'image/png');
  }
  get ready(): boolean {
    return !!this.file;
  }
  /** Inside the tap, and nothing awaited before `share`: Safari would refuse it. */
  open(): void {
    const { file } = this;
    if (!file) return;
    const data = { files: [file] };
    let can = false;
    try {
      can = !!navigator.canShare?.(data);
    } catch {
      /* an old browser: show the picture */
    }
    if (!can) return this.show();
    navigator.share(data).catch((e: unknown) => {
      if ((e as Error)?.name !== 'AbortError') this.show(); // AbortError = the player closed the sheet
    });
  }
  private show(): void {
    const box = el('div', 'k-shot', this.parent);
    el('img', '', box).src = this.url;
    el('div', 'say', box, 'ながおしで ほぞん');
    button('k-btn white', box, 'とじる', () => box.remove());
  }
}
