/**
 * The picture of a run, drawn from two sheets of heads. It knows nothing of the page, so it works
 * in a worker (share.worker.ts) as well as on the page.
 */
export interface Shot {
  title: string;
  line: string;
  score: string;
  /** '★★★☆☆' */
  stars: string;
  king: number;
  leader: string | null;
}
/** Pixels as the GPU gives them: bottom row first, colours multiplied by alpha. */
export interface Raw {
  px: Uint8Array<ArrayBuffer>;
  w: number;
  h: number;
}
export type Canvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Side of the King's picture, and of the five others in a row. */
export const KING_PX = 700, CAST_PX = 260;
const W = 1080, H = 1350, INK = '#3a1f86', FONT = '"Hiragino Maru Gothic ProN", "Hiragino Maru Gothic Pro", "M PLUS Rounded 1c", ui-rounded, sans-serif';

/** To the top row first and straight colours. */
export function upright({ px, w, h }: Raw): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 4, a = px[i + 3]!, k = a ? 255 / a : 0;
      out[o] = px[i]! * k;
      out[o + 1] = px[i + 1]! * k;
      out[o + 2] = px[i + 2]! * k;
      out[o + 3] = a;
    }
  }
  return out;
}
function sheet(make: (w: number, h: number) => Canvas, raw: Raw): Canvas {
  const cv = make(raw.w, raw.h);
  (cv.getContext('2d') as Ctx).putImageData(new ImageData(upright(raw), raw.w, raw.h), 0, 0);
  return cv;
}

export function drawShot(make: (w: number, h: number) => Canvas, o: Shot, king: Raw, rest: Raw): Canvas {
  const cv = make(W, H), c = cv.getContext('2d') as Ctx;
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
  shade(W / 2, 868, 215);
  c.drawImage(sheet(make, king), W / 2 - 370, 232, 740, 740);
  const cast = sheet(make, rest), S = CAST_PX;
  [[130, 915], [325, 990], [540, 1015], [755, 990], [950, 915]].forEach(([x, y], i) => {
    shade(x!, y! + 5, 82);
    c.drawImage(cast, i * S, 0, S, S, x! - 130, y! - 208, 260, 260);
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
  text(`しま ${o.stars}${o.leader ? `　リーダー ${o.leader}` : ''}`, 1310, 48, INK, '#fff', 0.24);
  return cv;
}
