/**
 * Portraits: the real 3D cast, rendered once into pixels, for the gift cards, the icons and the
 * result card. The pixels stay in plain memory, so a canvas that WebKit empties can be repainted
 * without the GPU.
 */
import * as THREE from 'three';
import { type Raw, upright } from '../game/shot';
import type { Repaints } from '../shell';
import { CreatureField, Crowns, DIE, encode, poseMatrix, SPECIES } from './cast';
import { FlowerField } from './flowers';
import { addLights } from './world';

const MOODS = 4;
/** Extra pictures in the last row: flowers with 1, 3, 5, 9 petals, a crown, an open 20. */
export const EXTRA = { flower1: 0, flower3: 1, flower5: 2, flower9: 3, crown: 4, flower20: 5 } as const;
export type ExtraName = keyof typeof EXTRA;

/**
 * What the moving pictures are drawn from: 1 = one bitmap, 2 = thirty small canvases, 0 = the big
 * canvas itself. That one lives in CPU memory (see repaint.ts): drawing from it many times a frame
 * into canvases on the GPU is slow on iPhones.
 */
export type FilmSource = 0 | 1 | 2;

export class Portraits {
  readonly canvas: HTMLCanvasElement;
  private readonly film: FilmSource;
  private readonly data: ImageData;
  private bitmap: ImageBitmap | null = null;
  private tiles: HTMLCanvasElement[] = [];

  /** Side of one picture in the sheet, in px. */
  private readonly S: number;

  constructor(renderer: THREE.WebGLRenderer, repaints: Repaints, S = 176, film: FilmSource = 0) {
    this.S = S;
    this.film = film;
    const W = S * SPECIES.length, H = S * (MOODS + 1);
    const data = (this.data = new ImageData(shoot(renderer, W, H), W, H));
    this.canvas = repaints.paintedCanvas(`portraits${S}`, W, H, (c) => c.putImageData(data, 0, 0), [S / 2, Math.round(S * 0.62)], () => this.copy());
    this.copy();
  }
  /** Which source is in use right now (the bitmap needs a moment), for the debug state. */
  get source(): string {
    return this.bitmap ? 'bitmap' : this.tiles.length ? 'tiles' : 'canvas';
  }
  /** Fast copies of the sheet; the canvas serves until they are there. */
  private copy(): void {
    const { S, data } = this;
    if (this.film === 1 && typeof createImageBitmap === 'function') {
      createImageBitmap(data).then((b) => {
        this.bitmap?.close();
        this.bitmap = b;
      }, () => undefined);
    } else if (this.film === 2) {
      this.tiles = Array.from({ length: SPECIES.length * (MOODS + 1) }, (_, i) => {
        const cv = document.createElement('canvas');
        cv.width = cv.height = S;
        const x = (i % SPECIES.length) * S, y = Math.floor(i / SPECIES.length) * S;
        cv.getContext('2d')!.putImageData(data, -x, -y, x, y, S, S);
        return cv;
      });
    }
  }
  /** Draw a creature with its middle at (x, y); `size` is the height of the whole picture. */
  head(c: CanvasRenderingContext2D, v: number, mood: number, x: number, y: number, size: number, rot = 0, sx = 1, sy = 1): void {
    this.draw(c, v, mood, x, y, size, rot, sx, sy);
  }
  extra(c: CanvasRenderingContext2D, name: ExtraName, x: number, y: number, size: number, rot = 0): void {
    this.draw(c, EXTRA[name], MOODS, x, y, size, rot, 1, 1);
  }
  private draw(c: CanvasRenderingContext2D, col: number, row: number, x: number, y: number, size: number, rot: number, sx: number, sy: number): void {
    const { S } = this;
    c.save();
    c.translate(x, y);
    if (rot) c.rotate(rot);
    c.scale(sx, sy);
    const tile = this.tiles[row * SPECIES.length + col];
    if (tile) c.drawImage(tile, -size / 2, -size / 2, size, size);
    else c.drawImage(this.bitmap ?? this.canvas, col * S, row * S, S, S, -size / 2, -size / 2, size, size);
    c.restore();
  }
}

function shoot(renderer: THREE.WebGLRenderer, W: number, H: number): Uint8ClampedArray<ArrayBuffer> {
  const scene = new THREE.Scene();
  addLights(scene);
  const field = new CreatureField(scene, 8), crowns = new Crowns(scene), flowers = new FlowerField(scene);
  const cam = new THREE.PerspectiveCamera(20, W / H, 1, 200);
  const cols = SPECIES.length, rows = MOODS + 1, cell = 1.62;
  const e = 0.72, dist = (rows * cell) / 2 / Math.tan(THREE.MathUtils.degToRad(10));
  cam.position.set(0, Math.sin(e) * dist, Math.cos(e) * dist);
  cam.lookAt(0, 0, 0);
  const up = new THREE.Vector3(0, Math.cos(e), -Math.sin(e)), at = new THREE.Vector3(), m = new THREE.Matrix4();
  field.begin();
  crowns.begin();
  flowers.begin();
  const place = (col: number, row: number, drop: number): THREE.Vector3 => at.copy(up).multiplyScalar(((rows - 1) / 2 - row) * cell - drop).setX((col - (cols - 1) / 2) * cell);
  for (let row = 0; row < MOODS; row++) {
    for (let v = 0; v < cols; v++) {
      place(v, row, 0.42);
      poseMatrix(m, at.x, at.y, at.z, { size: 0.98 });
      field.add(v, row, m);
    }
  }
  for (const [i, petals] of [[EXTRA.flower1, 1], [EXTRA.flower3, 3], [EXTRA.flower5, 5], [EXTRA.flower9, 9], [EXTRA.flower20, 20]] as const) {
    place(i, MOODS, 0.55);
    flowers.add({ x: at.x, y: at.y, z: at.z, petals, open: petals >= 5, joy: 0, ghost: 0, size: 1.25 }, 0);
  }
  place(EXTRA.crown, MOODS, 0.25);
  crowns.add(at.x, at.y, at.z, 1.5 * DIE.w, 0.1);
  field.end();
  crowns.end();
  flowers.end();

  const out = readPicture(renderer, scene, cam, W, H);
  scene.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
      o.dispose();
    }
  });
  return out;
}

/** Draw a scene off the screen on nothing. `read` takes the pixels; whoever has them disposes of the target. */
function offScreen<T>(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, W: number, H: number, read: (rt: THREE.WebGLRenderTarget) => T): T {
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
  const oldTarget = renderer.getRenderTarget(), oldAlpha = renderer.getClearAlpha(), oldColor = renderer.getClearColor(new THREE.Color());
  encode.value = 1;
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  const out = read(rt);
  encode.value = 0;
  renderer.setRenderTarget(oldTarget);
  renderer.setClearColor(oldColor, oldAlpha);
  return out;
}
/** The pixels at once: top row first, straight alpha. The page waits for the GPU. */
export function readPicture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8Array(w * h * 4);
  offScreen(renderer, scene, cam, w, h, (rt) => {
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
    rt.dispose();
  });
  return upright({ px, w, h });
}
/** The pixels when the GPU is done with them, without a frame that waits. */
export async function takePicture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, w: number, h: number): Promise<Raw> {
  const px = new Uint8Array(w * h * 4);
  const [rt, done] = offScreen(renderer, scene, cam, w, h, (t) => {
    const read = renderer.readRenderTargetPixelsAsync(t, 0, 0, w, h, px), gl = renderer.getContext() as WebGL2RenderingContext;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); // else a `readPicture` in the meantime would fail
    return [t, read] as const;
  });
  try {
    await done;
  } catch {
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
  }
  rt.dispose();
  return { px, w, h };
}
