/** The demo's painted textures: the six sides of a die, and the sky. */
import type { PaintFn } from '../shell';

const S = 256;
export const ATLAS = { w: S * 3, h: S * 2 };
/** Fields in the order of a box geometry: +x -x +y -y +z -z show 3 4 1 6 2 5. */
export const FACES = Array.from({ length: 6 }, (_, i) => ({ x: (i % 3) * S, y: Math.floor(i / 3) * S, w: S, h: S }));
const VALUES = [3, 4, 1, 6, 2, 5];

const PIPS: Record<number, [number, number][]> = {
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/** White, so that the colour of the instance tints it; the ink stays dark. */
export const paintFaces: PaintFn = (c) => {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, ATLAS.w, ATLAS.h);
  c.lineCap = 'round';
  FACES.forEach((f, i) => {
    c.save();
    c.translate(f.x + S / 2, f.y + S / 2);
    const value = VALUES[i]!;
    c.fillStyle = c.strokeStyle = '#43304f';
    if (value === 1) {
      // the one is the creature's face
      for (const s of [-1, 1]) {
        c.beginPath();
        c.ellipse(s * 38, -8, 13, 19, 0, 0, 7);
        c.fill();
      }
      c.fillStyle = '#ffffff';
      for (const s of [-1, 1]) {
        c.beginPath();
        c.arc(s * 38 - 4, -16, 5.5, 0, 7);
        c.fill();
      }
      c.fillStyle = 'rgba(240,90,110,.5)';
      for (const s of [-1, 1]) {
        c.beginPath();
        c.ellipse(s * 68, 22, 16, 10, 0, 0, 7);
        c.fill();
      }
      c.lineWidth = 8;
      c.beginPath();
      c.arc(0, 14, 18, 0.2, Math.PI - 0.2);
      c.stroke();
    } else {
      for (const [x, y] of PIPS[value]!) {
        c.beginPath();
        c.arc(x * 50, y * 50, 20, 0, 7);
        c.fill();
      }
    }
    c.restore();
  });
};

export const paintSky: PaintFn = (c, canvas) => {
  const g = c.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, '#5fc4f2');
  g.addColorStop(0.45, '#a6e4fb');
  g.addColorStop(0.7, '#6fd3e6');
  g.addColorStop(1, '#2fa9cf');
  c.fillStyle = g;
  c.fillRect(0, 0, canvas.width, canvas.height);
};
