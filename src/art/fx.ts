/**
 * Effects: every billboard of the game (confetti, stars, puffs, halos, cushions, bubbles) is an
 * instance of one mesh with one atlas, and every ring on the grass an instance of another: two
 * draw calls. Particles live in flat arrays, so a storm of them allocates nothing.
 */
import * as THREE from 'three';
import type { PaintFn, Repaints } from '../shell';
import { CFG } from '../sim/core';
import { paintedTexture } from './world';

export const PARTY = ['#ff4d8d', '#ffd23a', '#38d0ff', '#7ee04a', '#b07cff', '#ff8d2e', '#ffffff'] as const;

const CELL = 128;
const COLS = 4, ROWS = 4;
export const SPRITES = { confetti: 0, star: 1, spark: 2, puff: 3, halo: 4, pad: 5, padGold: 6, bubble: 7, petal: 8, glow: 9, dot: 10, note: 11, heart: 12, x1: 13, x2: 14, arrow: 15 } as const;
export type SpriteName = keyof typeof SPRITES;

function starPath(x: CanvasRenderingContext2D, R: number, r: number, n: number): void {
  x.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n, q = i % 2 ? r : R;
    if (i) x.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else x.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  x.closePath();
}
function cushion(x: CanvasRenderingContext2D, glow: boolean): void {
  const blob = (dy: number, col: string, s: number): void => {
    x.fillStyle = col;
    x.beginPath();
    for (const [a, b, r] of [[-30, 6, 21], [0, 0, 27], [30, 6, 21]] as const) {
      x.moveTo(a + r - s, b + dy);
      x.arc(a, b + dy, r - s, 0, 7);
    }
    x.fill();
  };
  blob(6, glow ? '#e88a00' : 'rgba(60,110,190,.4)', 0);
  blob(0, glow ? '#ffd23a' : '#eef6ff', 0);
  blob(-2, glow ? '#fff3a8' : '#ffffff', 7);
}
/** The round sign of a powered animal: ×4, or ×16 at the second level. */
function badge(x: CanvasRenderingContext2D, text: string, back: string): void {
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.arc(0, 0, 58, 0, 7);
  x.fill();
  x.fillStyle = back;
  x.beginPath();
  x.arc(0, 0, 50, 0, 7);
  x.fill();
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = `900 ${text.length > 2 ? 46 : 62}px "Hiragino Maru Gothic ProN", ui-rounded, sans-serif`;
  x.fillText(text, 0, 4);
}
const paintAtlas: PaintFn = (x) => {
  const cell = (name: SpriteName, draw: () => void): void => {
    const i = SPRITES[name];
    x.save();
    x.beginPath();
    x.rect((i % COLS) * CELL, Math.floor(i / COLS) * CELL, CELL, CELL);
    x.clip();
    x.translate((i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL / 2);
    x.fillStyle = '#fff';
    draw();
    x.restore();
  };
  const radial = (r: number, stops: [number, string][]): void => {
    const g = x.createRadialGradient(0, 0, 3, 0, 0, r);
    for (const [t, c] of stops) g.addColorStop(t, c);
    x.fillStyle = g;
    x.fillRect(-r, -r, 2 * r, 2 * r);
  };
  cell('confetti', () => {
    x.beginPath();
    x.roundRect(-40, -28, 80, 56, 12);
    x.fill();
  });
  cell('star', () => {
    x.lineJoin = 'round';
    x.lineWidth = 14;
    x.strokeStyle = 'rgba(255,255,255,.55)';
    starPath(x, 50, 25, 5);
    x.stroke();
    x.fill();
  });
  cell('spark', () => {
    starPath(x, 60, 11, 4);
    x.fill();
  });
  cell('puff', () => radial(60, [[0, 'rgba(255,255,255,1)'], [0.7, 'rgba(255,255,255,.8)'], [1, 'rgba(255,255,255,0)']]));
  cell('halo', () => {
    radial(61, [[0, 'rgba(255,255,255,.95)'], [0.55, 'rgba(255,240,120,.6)'], [1, 'rgba(255,220,60,0)']]);
    x.fillStyle = 'rgba(255,255,255,.7)';
    for (let i = 0; i < 12; i++) {
      x.rotate(Math.PI / 6);
      x.beginPath();
      x.moveTo(-4, -30);
      x.lineTo(0, -62);
      x.lineTo(4, -30);
      x.fill();
    }
  });
  cell('pad', () => cushion(x, false));
  cell('padGold', () => cushion(x, true));
  cell('bubble', () => {
    x.fillStyle = 'rgba(60,40,110,.55)';
    x.beginPath();
    x.arc(0, 3, 57, 0, 7);
    x.fill();
    x.fillStyle = '#ffffff';
    x.beginPath();
    x.arc(0, 0, 55, 0, 7);
    x.fill();
  });
  cell('petal', () => {
    x.beginPath();
    x.moveTo(0, 52);
    x.bezierCurveTo(-52, 14, -34, -52, 0, -34);
    x.bezierCurveTo(34, -52, 52, 14, 0, 52);
    x.fill();
    x.fillStyle = 'rgba(255,255,255,.55)';
    x.beginPath();
    x.ellipse(-12, -4, 7, 17, 0.35, 0, 7);
    x.fill();
  });
  cell('glow', () => radial(62, [[0, 'rgba(255,255,255,.9)'], [0.4, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]));
  cell('dot', () => {
    x.beginPath();
    x.arc(0, 0, 50, 0, 7);
    x.fill();
  });
  cell('heart', () => {
    x.beginPath();
    x.moveTo(0, 50);
    x.bezierCurveTo(-78, -4, -44, -62, 0, -24);
    x.bezierCurveTo(44, -62, 78, -4, 0, 50);
    x.fill();
  });
  cell('x1', () => badge(x, `×${CFG.pw}`, '#e2407c'));
  cell('x2', () => badge(x, `×${CFG.pw ** 2}`, '#7a3cf0'));
  cell('arrow', () => {
    x.beginPath();
    x.moveTo(-50, 12);
    x.quadraticCurveTo(-26, -26, 10, -18);
    x.lineTo(8, -42);
    x.lineTo(54, -2);
    x.lineTo(12, 34);
    x.lineTo(10, 12);
    x.quadraticCurveTo(-18, 6, -30, 30);
    x.closePath();
    x.lineJoin = 'round';
    x.lineWidth = 16;
    x.strokeStyle = '#3b2470';
    x.stroke();
    x.fill();
  });
  cell('note', () => {
    x.beginPath();
    x.ellipse(-16, 34, 22, 16, -0.4, 0, 7);
    x.fill();
    x.fillRect(-2, -46, 9, 80);
    x.beginPath();
    x.moveTo(7, -46);
    x.quadraticCurveTo(40, -34, 32, 2);
    x.quadraticCurveTo(28, -20, 7, -22);
    x.fill();
  });
};

const linear = new Map<string, THREE.Color>();
export function colorOf(c: string): THREE.Color {
  let v = linear.get(c);
  if (!v) linear.set(c, (v = new THREE.Color(c)));
  return v;
}

/** Instances with a matrix and a tint (rgb, alpha); the base of the two effect meshes. */
class Tinted {
  readonly mesh: THREE.InstancedMesh;
  readonly tint: THREE.InstancedBufferAttribute;
  readonly cell: THREE.InstancedBufferAttribute;
  readonly cap: number;
  constructor(scene: THREE.Object3D, geo: THREE.BufferGeometry, cap: number, map: THREE.Texture | null, order: number) {
    this.cap = cap;
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    geo.setAttribute('iTint', this.tint);
    geo.setAttribute('iCell', this.cell);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { map: { value: map } },
      vertexShader: `attribute vec4 iTint; attribute float iCell; varying vec4 vTint; varying vec2 vAt;
        void main(){
          vTint = iTint;
          vAt = (vec2(mod(iCell, ${COLS}.0), ${ROWS - 1}.0 - floor(iCell / ${COLS}.0)) + uv) / vec2(${COLS}.0, ${ROWS}.0);
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vTint; varying vec2 vAt;
        void main(){
          gl_FragColor = vTint${map ? ' * texture2D(map, vAt)' : ''};
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }
  flush(): void {
    const n = this.mesh.count;
    this.mesh.visible = n > 0;
    if (!n) return;
    for (const [a, k] of [[this.mesh.instanceMatrix, 16], [this.tint, 4], [this.cell, 1]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * k);
      a.needsUpdate = true;
    }
  }
}

export interface Burst {
  n?: number;
  speed?: number;
  up?: number;
  size?: number;
  life?: number;
  colors?: readonly string[];
  gravity?: number;
  drag?: number;
  delay?: number;
  /** Signs with text do not turn. */
  upright?: boolean;
}

const FIELDS = 19;
const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, G = 6, DRAG = 7, SIZE = 8, LIFE = 9, AGE = 10, ROT = 11, VR = 12, FLIP = 13, KIND = 14, CR = 15, CG = 16, CB = 17, HOME = 18;

export class Billboards {
  private readonly t: Tinted;
  private readonly p: Float32Array;
  private n = 0;
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly rand: () => number;
  /** 1, or less with "reduce motion": how many particles a burst really gets. */
  density = 1;
  private readonly cap: number;

  constructor(scene: THREE.Object3D, repaints: Repaints, rand: () => number, cap = 760) {
    this.rand = rand;
    this.cap = cap - 80;
    this.p = new Float32Array(this.cap * FIELDS);
    this.t = new Tinted(scene, new THREE.PlaneGeometry(1, 1), cap, paintedTexture(repaints, 'sprites', COLS * CELL, ROWS * CELL, paintAtlas, [64, 64]), 5);
  }
  private r(a: number, b: number): number {
    return a + this.rand() * (b - a);
  }
  get count(): number {
    return this.n;
  }
  get object(): THREE.Object3D {
    return this.t.mesh;
  }

  private spawn(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, g: number, drag: number, size: number, life: number, age: number, vr: number, flip: number, color: string, home = -1, rot = this.r(0, 6)): void {
    if (this.n >= this.cap) return;
    const c = colorOf(color);
    this.p.set([x, y, z, vx, vy, vz, g, drag, size, life, age, rot, vr, flip, kind, c.r, c.g, c.b, home], this.n++ * FIELDS);
  }
  burst(kind: SpriteName, x: number, y: number, z: number, o: Burst = {}): void {
    const { n = 10, speed = 3, up = 3, size = 0.22, life = 0.8, colors = PARTY, gravity = 9, drag = 1.2, delay = 0, upright = false } = o;
    const count = n <= 2 ? n : Math.ceil(n * this.density);
    for (let i = 0; i < count; i++) {
      const a = this.r(0, Math.PI * 2), v = this.r(0.35, 1) * speed;
      this.spawn(SPRITES[kind], x, y, z, Math.cos(a) * v, this.r(0.3, 1) * up, Math.sin(a) * v * 0.8, gravity, drag, size * this.r(0.7, 1.25), life * this.r(0.7, 1.2), -delay * this.rand(), upright || kind === 'puff' || kind === 'glow' ? 0 : this.r(-7, 7), kind === 'confetti' ? this.r(5, 14) : 0, colors[Math.floor(this.rand() * colors.length)]!, -1, upright ? 0 : undefined);
    }
  }
  rain(n: number, w: number, top: number, d: number, kind: SpriteName = 'confetti', colors: readonly string[] = PARTY): void {
    for (let i = 0; i < n * this.density; i++) this.spawn(SPRITES[kind], this.r(-w, w), this.r(top * 0.6, top), this.r(-d, d), this.r(-0.4, 0.4), this.r(-1.5, -0.4), 0, 1.2, 0.6, this.r(0.14, 0.26), this.r(1.8, 3), -this.r(0, 0.9), this.r(-6, 6), this.r(4, 12), colors[Math.floor(this.rand() * colors.length)]!);
  }
  private readonly homes: THREE.Vector3[] = [];
  /** Petals that fly from a place to a flower (or to the score) and vanish there. */
  fly(kind: SpriteName, from: THREE.Vector3, to: THREE.Vector3, o: { n?: number; life?: number; size?: number; color?: string; delay?: number } = {}): void {
    const { n = 1, life = 0.45, size = 0.34, color = '#ff6fb0', delay = 0 } = o;
    let h = this.homes.findIndex((v) => v.equals(to));
    if (h < 0) {
      if (this.homes.length > 40) this.homes.length = 0;
      h = this.homes.push(to.clone()) - 1;
    }
    for (let i = 0; i < n; i++) this.spawn(SPRITES[kind], from.x + this.r(-0.3, 0.3), from.y + this.r(0, 0.4), from.z, this.r(-3, 3), this.r(2, 5), this.r(-1, 1), 0, 2, size, life, -delay - i * 0.045, this.r(-9, 9), 0, color, h);
  }
  clear(): void {
    this.n = 0;
  }

  begin(cam: THREE.Camera): void {
    this.t.mesh.count = 0;
    cam.matrixWorld.extractBasis(this.right, this.up, this.fwd);
  }
  /** One sprite for this frame only. */
  put(kind: SpriteName, x: number, y: number, z: number, w: number, h: number, rot: number, color: string, alpha = 1): void {
    const c = colorOf(color);
    this.emit(SPRITES[kind], x, y, z, w, h, rot, c.r, c.g, c.b, alpha);
  }
  private emit(cell: number, x: number, y: number, z: number, w: number, h: number, rot: number, r: number, g: number, b: number, a: number): void {
    const k = this.t.mesh.count;
    if (k >= this.t.cap) return;
    const c = Math.cos(rot), s = Math.sin(rot), R = this.right, U = this.up, m = this.t.mesh.instanceMatrix.array as Float32Array, o = k * 16;
    m[o] = (R.x * c + U.x * s) * w; m[o + 1] = (R.y * c + U.y * s) * w; m[o + 2] = (R.z * c + U.z * s) * w; m[o + 3] = 0;
    m[o + 4] = (U.x * c - R.x * s) * h; m[o + 5] = (U.y * c - R.y * s) * h; m[o + 6] = (U.z * c - R.z * s) * h; m[o + 7] = 0;
    m[o + 8] = this.fwd.x; m[o + 9] = this.fwd.y; m[o + 10] = this.fwd.z; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const t = this.t.tint.array as Float32Array, q = k * 4;
    t[q] = r; t[q + 1] = g; t[q + 2] = b; t[q + 3] = a;
    this.t.cell.array[k] = cell;
    this.t.mesh.count = k + 1;
  }
  update(dt: number): void {
    const p = this.p;
    for (let i = 0; i < this.n; ) {
      const o = i * FIELDS;
      const age = (p[o + AGE]! += dt);
      const life = p[o + LIFE]!;
      if (age >= life) {
        this.n--;
        p.copyWithin(o, this.n * FIELDS, (this.n + 1) * FIELDS);
        continue;
      }
      i++;
      if (age < 0) continue;
      const k = Math.exp(-p[o + DRAG]! * dt);
      p[o + VX]! *= k;
      p[o + VY] = (p[o + VY]! - p[o + G]! * dt) * k;
      p[o + VZ]! *= k;
      p[o + X]! += p[o + VX]! * dt;
      p[o + Y]! += p[o + VY]! * dt;
      p[o + Z]! += p[o + VZ]! * dt;
      const home = p[o + HOME]! < 0 ? undefined : this.homes[p[o + HOME]!];
      if (home) {
        const q = Math.min(1, Math.pow(age / life, 2.2) * 0.35 * dt * 60);
        p[o + X]! += (home.x - p[o + X]!) * q;
        p[o + Y]! += (home.y - p[o + Y]!) * q;
        p[o + Z]! += (home.z - p[o + Z]!) * q;
      }
      p[o + ROT]! += p[o + VR]! * dt;
    }
  }
  end(): void {
    const p = this.p;
    for (let i = 0; i < this.n; i++) {
      const o = i * FIELDS, age = p[o + AGE]!;
      if (age < 0) continue;
      const t = age / p[o + LIFE]!, homing = p[o + HOME]! >= 0;
      const size = p[o + SIZE]! * Math.min(1, t * 9) * (t > 0.7 && !homing ? (1 - t) / 0.3 : 1);
      const flip = p[o + FLIP]!;
      this.emit(p[o + KIND]!, p[o + X]!, p[o + Y]!, p[o + Z]!, size * (flip ? Math.cos(age * flip) : 1), size, p[o + ROT]!, p[o + CR]!, p[o + CG]!, p[o + CB]!, 1);
    }
    this.t.flush();
  }
}

/** Flat rings on the grass: shock waves, and marks under those who will pop. */
export class Rings {
  private readonly t: Tinted;
  private readonly waves = Array.from({ length: 28 }, () => ({ x: 0, z: 0, color: '#ffffff', age: 1, life: 1, to: 1 }));
  private w = 0;
  constructor(scene: THREE.Object3D) {
    this.t = new Tinted(scene, new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), 160, null, 3);
  }
  wave(x: number, z: number, to = 2, color = '#ffffff', life = 0.45, delay = 0): void {
    Object.assign(this.waves[this.w++ % this.waves.length]!, { x, z, to, color, life, age: -delay });
  }
  clear(): void {
    for (const w of this.waves) w.age = w.life;
  }
  get object(): THREE.Object3D {
    return this.t.mesh;
  }
  begin(): void {
    this.t.mesh.count = 0;
  }
  mark(x: number, z: number, s: number, color: string, alpha = 1, y = 0.04): void {
    const k = this.t.mesh.count;
    if (k >= this.t.cap) return;
    const m = this.t.mesh.instanceMatrix.array as Float32Array, o = k * 16;
    m.fill(0, o, o + 16);
    m[o] = m[o + 5] = m[o + 10] = s;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const c = colorOf(color), t = this.t.tint.array as Float32Array;
    t[k * 4] = c.r; t[k * 4 + 1] = c.g; t[k * 4 + 2] = c.b; t[k * 4 + 3] = alpha;
    this.t.mesh.count = k + 1;
  }
  end(dt: number): void {
    for (const r of this.waves) {
      if (r.age >= r.life) continue;
      r.age += dt;
      const t = r.age / r.life;
      if (t >= 0 && t < 1) this.mark(r.x, r.z, 0.2 + (r.to - 0.2) * (1 - Math.pow(1 - t, 3)), r.color, 1 - t, 0.06);
    }
    this.t.flush();
  }
}
