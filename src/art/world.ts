/**
 * World: sky, cloud sea, the floating garden islands and what grows on them. All made in code.
 * An island is four draw calls, the sky one, all clouds one, all blob shadows one.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PaintFn, Repaints } from '../shell';
import { candyMaterial } from './cast';

type Geo = THREE.BufferGeometry;
export interface Spot {
  x: number;
  z: number;
}

export interface Theme {
  id: string;
  name: string;
  sky: [string, string, string];
  grass: [string, string, string];
  lip: string;
  earth: [string, string, string];
  leaf: [string, string];
  flower: [string, string, string];
  sun: string;
  cloud: string;
  props: 'garden' | 'palms' | 'snow' | 'sweets' | 'royal';
  fall: string;
}

/** One per island, in the order of a run; the last one is the King's. All of them are daytime. */
export const THEMES: readonly Theme[] = [
  { id: 'hara', name: 'はらっぱじま', sky: ['#1f86ff', '#72c9ff', '#e4fbff'], grass: ['#8fdc3f', '#78cc34', '#c4f26a'], lip: '#59b52c', earth: ['#d98c45', '#b4652f', '#7a4224'], leaf: ['#3fbf4a', '#6fd83f'], flower: ['#ffffff', '#ff6f9f', '#ffe23a'], sun: '#fff6b0', cloud: '#ffffff', props: 'garden', fall: '120,215,255' },
  { id: 'sakura', name: 'さくらじま', sky: ['#5b8dff', '#ffb3d9', '#fff0e8'], grass: ['#a6e05a', '#93d24c', '#dcf58c'], lip: '#6fbc3c', earth: ['#e39a72', '#bd6c55', '#80423e'], leaf: ['#ff8fc4', '#ffc2de'], flower: ['#ffffff', '#ff8fc4', '#ffd0e6'], sun: '#fff0f6', cloud: '#fff4fa', props: 'garden', fall: '150,215,255' },
  { id: 'umi', name: 'みなみじま', sky: ['#0072e8', '#22c8f0', '#d6fff4'], grass: ['#ffe28a', '#f8d26c', '#fff3bf'], lip: '#efb94e', earth: ['#e89a55', '#c26b3c', '#86432b'], leaf: ['#14b86a', '#4fd97c'], flower: ['#ff5a5a', '#ffffff', '#ff9a2e'], sun: '#ffffd0', cloud: '#ffffff', props: 'palms', fall: '90,225,235' },
  { id: 'yuki', name: 'ゆきじま', sky: ['#4b6fe8', '#9fc6ff', '#f4f6ff'], grass: ['#dcecff', '#c9defa', '#ffffff'], lip: '#b4cef4', earth: ['#8fa6d8', '#6a7cba', '#46508a'], leaf: ['#2fae8a', '#e8f8ff'], flower: ['#ffffff', '#8fd4ff', '#ffc2de'], sun: '#ffffff', cloud: '#ffffff', props: 'snow', fall: '170,220,255' },
  { id: 'okashi', name: 'おかしじま', sky: ['#19b8c9', '#8ff0dc', '#fff6d2'], grass: ['#ffd9e6', '#ffc6da', '#fff3f8'], lip: '#ff8fb8', earth: ['#f2c078', '#a8623a', '#6b3a26'], leaf: ['#ff5f8f', '#ffe066'], flower: ['#ffffff', '#5fd6ff', '#ffe23a'], sun: '#fff8c8', cloud: '#fffaf0', props: 'sweets', fall: '255,190,110' },
  { id: 'kin', name: 'おうさまじま', sky: ['#7a3cf0', '#ff7ab0', '#ffe68a'], grass: ['#9fe04a', '#87cf3c', '#d8f870'], lip: '#62b530', earth: ['#f0a83c', '#cc742c', '#8c4626'], leaf: ['#ffb31f', '#ffd93d'], flower: ['#ffffff', '#ffd93d', '#ff6f9f'], sun: '#fff2a0', cloud: '#fff6e0', props: 'royal', fall: '255,225,130' },
];
export const KING_THEME = THEMES.length - 1;

let seed = 7;
const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- sky

/** A full-screen shader; `rays` 0..1 turns the sun rays up for the great moments. */
export class Sky {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.Camera();
  readonly u = {
    top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() },
    sun: { value: new THREE.Color() }, t: { value: 0 }, rays: { value: 0 }, aspect: { value: 1 },
  };
  private readonly goal = { top: new THREE.Color(), mid: new THREE.Color(), bot: new THREE.Color(), sun: new THREE.Color() };

  constructor() {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform vec3 top, mid, bot, sun; uniform float t, rays, aspect; varying vec2 v;
        void main(){
          vec3 c = v.y > 0.55 ? mix(mid, top, smoothstep(0.55, 1.0, v.y)) : mix(bot, mid, smoothstep(0.05, 0.55, v.y));
          vec2 p = vec2(v.x - 0.5, (v.y - mix(0.9, 0.52, rays)) * aspect);
          float d = length(p), a = atan(p.y, p.x);
          float ray = smoothstep(0.1, 0.9, sin(a * 14.0 + t * (0.25 + rays * 1.6)));
          float glow = exp(-d * 3.2);
          c += sun * glow * (0.28 + rays * 0.35);
          c = mix(c, sun, ray * (0.07 + rays * 0.5) * smoothstep(0.05, 0.35, d) * (1.0 - smoothstep(0.5, 1.5, d)));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }
  /** The colours glide there (`now`: at once). */
  setTheme(T: Theme, now = false): void {
    this.goal.top.set(T.sky[0]);
    this.goal.mid.set(T.sky[1]);
    this.goal.bot.set(T.sky[2]);
    this.goal.sun.set(T.sun);
    if (now) this.update(1e3);
  }
  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 4.5);
    this.u.top.value.lerp(this.goal.top, k);
    this.u.mid.value.lerp(this.goal.mid, k);
    this.u.bot.value.lerp(this.goal.bot, k);
    this.u.sun.value.lerp(this.goal.sun, k);
  }
}

// ---------------------------------------------------------------- textures

/** A texture that paints itself again when WebKit empties its canvas. */
export function paintedTexture(repaints: Repaints, name: string, w: number, h: number, paint: PaintFn, probe: readonly [number, number]): THREE.CanvasTexture {
  let t: THREE.CanvasTexture | null = null;
  const canvas = repaints.paintedCanvas(name, w, h, paint, probe, () => {
    if (t) t.needsUpdate = true;
  });
  t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const paintCloud: PaintFn = (x) => {
  const puffs = [[60, 100, 40], [104, 76, 54], [160, 84, 48], [200, 104, 34], [130, 104, 44]] as const;
  const blob = (dy: number, color: string, shrink: number): void => {
    x.fillStyle = color;
    x.beginPath();
    for (const [a, b, r] of puffs) {
      x.moveTo(a + r - shrink, b + dy);
      x.arc(a, b + dy, r - shrink, 0, 7);
    }
    x.rect(60, 100 + dy, 140, 38 - shrink);
    x.fill();
  };
  blob(0, '#cfe2ff', 0);
  blob(-7, '#eef5ff', 4);
  blob(-13, '#ffffff', 10);
};

const paintShadow: PaintFn = (x) => {
  const g = x.createRadialGradient(48, 48, 6, 48, 48, 46);
  g.addColorStop(0, 'rgba(20,40,20,.55)');
  g.addColorStop(0.62, 'rgba(20,40,20,.34)');
  g.addColorStop(1, 'rgba(20,40,20,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 96, 96);
};

/** Soft blob shadows, all in one draw call. */
export class Shadows {
  private readonly mesh: THREE.InstancedMesh;
  private readonly o = new THREE.Matrix4();
  private readonly cap: number;
  constructor(scene: THREE.Object3D, repaints: Repaints, cap = 220) {
    this.cap = cap;
    const mat = new THREE.MeshBasicMaterial({ map: paintedTexture(repaints, 'shadow', 96, 96, paintShadow, [48, 48]), transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
  }
  begin(): void {
    this.mesh.count = 0;
  }
  add(x: number, z: number, size: number, y = 0.022): void {
    if (this.mesh.count >= this.cap || size <= 0.01) return;
    this.o.makeScale(size * 1.18, 1, size * 1.06).setPosition(x + 0.07 * size, y, z + 0.06 * size);
    this.mesh.setMatrixAt(this.mesh.count++, this.o);
  }
  end(): void {
    const a = this.mesh.instanceMatrix;
    a.clearUpdateRanges();
    a.addUpdateRange(0, this.mesh.count * 16);
    a.needsUpdate = true;
    this.mesh.visible = this.mesh.count > 0;
  }
}

// ---------------------------------------------------------------- island

/** A soft wobbly superellipse. */
function outline(a: number, hx: number, hz: number): [number, number] {
  const c = Math.cos(a), s = Math.sin(a), n = 3.6;
  const k = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n);
  const w = 1 + 0.028 * Math.sin(a * 7 + 1.3) + 0.018 * Math.sin(a * 13);
  return [c * k * hx * w, s * k * hz * w];
}

const paintLawn = (T: Theme, hx: number, hz: number, cells: readonly Spot[]): PaintFn => (x, canvas) => {
  const W = canvas.width, H = canvas.height;
  const px = (v: number): number => (v / (hx * 2.1) + 0.5) * W;
  const pz = (v: number): number => (v / (hz * 2.1) + 0.5) * H;
  x.fillStyle = T.grass[0];
  x.fillRect(0, 0, W, H);
  x.fillStyle = T.grass[1];
  for (let i = -6; i < 16; i += 2) {
    x.save();
    x.translate(i * 80, 0);
    x.rotate(0.35);
    x.fillRect(0, -200, 80, H + 500);
    x.restore();
  }
  seed = 11;
  const sweets = T.props === 'sweets';
  for (let i = 0; i < 900; i++) {
    const a = rnd() * W, b = rnd() * H;
    x.fillStyle = rnd() < 0.5 ? T.grass[2] : T.grass[1];
    x.globalAlpha = 0.7;
    x.beginPath();
    if (T.props === 'garden' || T.props === 'royal') {
      x.moveTo(a - 5, b);
      x.lineTo(a - 1, b - 9);
      x.lineTo(a + 1, b - 1);
      x.lineTo(a + 5, b - 8);
      x.lineTo(a + 6, b);
    } else x.arc(a, b, 1.5 + (i % 3), 0, 7);
    x.fill();
  }
  // a stepping pad under every cell shows who is whose neighbour
  for (const c of cells) {
    const cx = px(c.x), cz = pz(c.z), rx = (0.47 / (hx * 2.1)) * W, rz = (0.47 / (hz * 2.1)) * H;
    x.globalAlpha = 0.5;
    x.fillStyle = T.grass[2];
    x.beginPath();
    x.ellipse(cx, cz, rx, rz, 0, 0, 7);
    x.fill();
  }
  x.globalAlpha = 1;
  for (let i = 0; i < 170; i++) {
    const a = rnd() * W, b = rnd() * H, col = T.flower[i % 3]!, r = 4 + rnd() * 3;
    x.fillStyle = col;
    if (sweets) { // sprinkles on the icing
      x.save();
      x.translate(a, b);
      x.rotate(rnd() * 6);
      x.beginPath();
      x.roundRect(-9, -3.2, 18, 6.4, 3.2);
      x.fill();
      x.restore();
      continue;
    }
    if (T.props === 'snow') {
      x.beginPath();
      for (let k = 0; k < 4; k++) x.ellipse(a, b, r * 1.5, r * 0.4, (k * Math.PI) / 4, 0, 7);
      x.fill();
      continue;
    }
    for (let k = 0; k < 5; k++) {
      const q = (k / 5) * 6.283;
      x.beginPath();
      x.arc(a + Math.cos(q) * r, b + Math.sin(q) * r, r * 0.72, 0, 7);
      x.fill();
    }
    x.fillStyle = col === '#ffe23a' || col === '#ffd93d' ? '#ff8a1c' : '#ffd21f';
    x.beginPath();
    x.arc(a, b, r * 0.62, 0, 7);
    x.fill();
  }
};

/** The lawn, with a travelling ripple done in the vertex shader. */
function lawnMesh(map: THREE.Texture, hx: number, hz: number, ripple: { value: THREE.Vector4 }): THREE.Mesh {
  const SEG = 96, RINGS = 26;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let r = 0; r <= RINGS; r++) {
    for (let s = 0; s < SEG; s++) {
      const [ox, oz] = outline((s / SEG) * Math.PI * 2, hx, hz);
      const x = (ox * r) / RINGS, z = (oz * r) / RINGS;
      pos.push(x, 0, z);
      uv.push(x / (hx * 2.1) + 0.5, 1 - (z / (hz * 2.1) + 0.5));
    }
  }
  for (let r = 0; r < RINGS; r++) {
    for (let s = 0; s < SEG; s++) {
      const a = r * SEG + s, b = r * SEG + ((s + 1) % SEG), c = a + SEG, d = b + SEG;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ map });
  mat.onBeforeCompile = (s) => {
    s.uniforms.rip = ripple;
    s.vertexShader = 'uniform vec4 rip; varying float vWave;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float d = distance(position.xz, rip.xy);
      float front = rip.z * 7.0;
      float w = exp(-pow((d - front) * 2.3, 2.0)) * rip.w * max(0.0, 1.0 - rip.z * 1.1);
      transformed.y += w * 0.22;
      vWave = w;`);
    s.fragmentShader = 'varying float vWave;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += vec3(0.55, 0.62, 0.3) * vWave;\n#include <opaque_fragment>');
  };
  return new THREE.Mesh(geo, mat);
}

type Level = [y: number, scale: number, color: string, jitter: number];
function ringGeo(hx: number, hz: number, levels: Level[], seg: number, flat: boolean): Geo {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color();
  type P = [number, number, number, string];
  const rows = levels.map(([y, scale, color, jitter], r) => {
    const ring: P[] = [];
    for (let s = 0; s < seg; s++) {
      const [ox, oz] = outline((s / seg) * Math.PI * 2, hx, hz);
      const j = 1 + (rnd() - 0.5) * jitter;
      const drip = r === 2 && !flat ? (s % 4 < 2 ? -0.14 : 0.02) : 0;
      ring.push([ox * scale * j, y + drip + (flat ? (rnd() - 0.5) * jitter * 2 : 0), oz * scale * j, color]);
    }
    return ring;
  });
  const put = (p: P, color: string): void => {
    pos.push(p[0], p[1], p[2]);
    c.set(color);
    col.push(c.r, c.g, c.b);
  };
  for (let r = 0; r < rows.length - 1; r++) {
    for (let s = 0; s < seg; s++) {
      const up = rows[r]!, down = rows[r + 1]!, n = (s + 1) % seg;
      const a = up[s]!, b = up[n]!, d = down[s]!, e = down[n]!;
      put(a, a[3]); put(b, b[3]); put(d, d[3]);
      put(b, b[3]); put(e, d[3]); put(d, d[3]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function paint(geo: Geo, color: string, m?: THREE.Matrix4): Geo {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (m) g.applyMatrix4(m);
  return g;
}
const at = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx): THREE.Matrix4 => new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z);
const turned = (rx: number, ry: number, rz: number, x: number, y: number, z: number, s = 1): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
const soft = (r: number): Geo => new THREE.SphereGeometry(r, 12, 9);
const post = (a: number, b: number, h: number, seg = 8): Geo => new THREE.CylinderGeometry(a, b, h, seg);

function tree(parts: Geo[], T: Theme, x: number, z: number, s: number): void {
  parts.push(paint(post(0.09, 0.14, 0.7), '#a8663a', at(x, 0.35 * s, z, s)));
  parts.push(paint(soft(0.5), T.leaf[0], at(x, 0.98 * s, z, s)));
  parts.push(paint(soft(0.34), T.leaf[1], at(x - 0.26 * s, 1.22 * s, z + 0.16 * s, s)));
  parts.push(paint(soft(0.3), T.leaf[0], at(x + 0.34 * s, 0.82 * s, z + 0.1 * s, s)));
  for (const [a, b, c] of [[0.16, 1.2, 0.42], [-0.3, 0.86, 0.4], [0.36, 0.98, 0.34]] as const) parts.push(paint(soft(0.08), T.flower[1], at(x + a * s, b * s, z + c * s, s)));
}
function palm(parts: Geo[], T: Theme, x: number, z: number, s: number, lean: number): void {
  for (let i = 0; i < 6; i++) parts.push(paint(post(0.085 - i * 0.004, 0.11 - i * 0.004, 0.22), i % 2 ? '#c98a4a' : '#b87838', turned(0, 0, -lean * i * 0.09, x + lean * i * i * 0.022 * s, (0.1 + i * 0.2) * s, z, s)));
  const tx = x + lean * 0.75 * s, ty = 1.3 * s;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    for (let k = 0; k < 3; k++) {
      const r = 0.2 + k * 0.23;
      parts.push(paint(soft(0.17 - k * 0.03), i % 2 ? T.leaf[1] : T.leaf[0], new THREE.Matrix4().makeRotationY(-a).multiply(at(0, 0, 0, 1.25, 0.34, 0.7)).setPosition(tx + Math.cos(a) * r * s, ty + (0.1 - k * k * 0.075) * s, z + Math.sin(a) * r * s)));
    }
  }
  for (const [a, b] of [[-0.1, 0.1], [0.12, 0.08], [0, -0.1]] as const) parts.push(paint(soft(0.09), '#8a4f2a', at(tx + a * s, ty - 0.07 * s, z + (b + 0.05) * s, s)));
}
function fir(parts: Geo[], x: number, z: number, s: number): void {
  parts.push(paint(post(0.08, 0.1, 0.3), '#8a5a3a', at(x, 0.15 * s, z, s)));
  for (let i = 0; i < 3; i++) {
    parts.push(paint(new THREE.ConeGeometry(0.5 - i * 0.12, 0.52, 12), '#2fae8a', at(x, (0.5 + i * 0.32) * s, z, s)));
    parts.push(paint(new THREE.ConeGeometry(0.36 - i * 0.1, 0.32, 12), '#ffffff', at(x, (0.63 + i * 0.32) * s, z, s)));
  }
}
function snowman(parts: Geo[], x: number, z: number, s: number): void {
  parts.push(paint(soft(0.3), '#ffffff', at(x, 0.24 * s, z, s)));
  parts.push(paint(soft(0.22), '#ffffff', at(x, 0.64 * s, z, s)));
  for (const d of [-1, 1]) parts.push(paint(soft(0.03), '#2b1638', at(x + d * 0.08 * s, 0.69 * s, z + 0.2 * s, s)));
  parts.push(paint(new THREE.ConeGeometry(0.035, 0.16, 7), '#ff8d2e', turned(Math.PI / 2, 0, 0, x, 0.63 * s, z + 0.27 * s, s)));
  parts.push(paint(post(0.17, 0.17, 0.09, 14), '#ff4d6d', at(x, 0.45 * s, z, s)));
  parts.push(paint(post(0.15, 0.17, 0.2, 14), '#ff4d6d', at(x, 0.9 * s, z, s)));
  parts.push(paint(soft(0.06), '#ffffff', at(x, 1.02 * s, z, s)));
}
function lolly(parts: Geo[], x: number, z: number, s: number, a: string, b: string): void {
  parts.push(paint(post(0.05, 0.05, 1.0), '#ffffff', at(x, 0.5 * s, z, s)));
  parts.push(paint(post(0.44, 0.44, 0.16, 26), a, turned(1.25, 0, 0, x, 1.2 * s, z, s)));
  for (let i = 0; i < 20; i++) {
    const t = i * 0.52, r = 0.04 + i * 0.019;
    parts.push(paint(soft(0.055), i % 2 ? b : '#ffffff', at(x + Math.cos(t) * r * s, (1.2 + Math.sin(t) * r * 0.95 + 0.02) * s, z + (0.12 - Math.sin(t) * r * 0.3) * s, s)));
  }
}
function cupcake(parts: Geo[], x: number, z: number, s: number, icing: string): void {
  parts.push(paint(post(0.27, 0.19, 0.26, 12), '#ffcf7a', at(x, 0.13 * s, z, s)));
  parts.push(paint(soft(0.29), icing, at(x, 0.31 * s, z, s, s * 0.7, s)));
  parts.push(paint(soft(0.19), icing, at(x, 0.48 * s, z, s, s * 0.8, s)));
  parts.push(paint(soft(0.08), '#ff3355', at(x, 0.65 * s, z, s)));
}
function bush(parts: Geo[], T: Theme, x: number, z: number, s: number): void {
  parts.push(paint(soft(0.3), T.leaf[0], at(x, 0.14 * s, z, s, s * 0.85, s)));
  parts.push(paint(soft(0.22), T.leaf[1], at(x + 0.24 * s, 0.12 * s, z + 0.06, s)));
  parts.push(paint(soft(0.2), T.leaf[0], at(x - 0.22 * s, 0.09 * s, z + 0.08, s)));
}
function mushroom(parts: Geo[], x: number, z: number, s: number): void {
  parts.push(paint(post(0.07, 0.1, 0.22, 10), '#fff2dc', at(x, 0.11 * s, z, s)));
  parts.push(paint(new THREE.SphereGeometry(0.22, 14, 8, 0, 7, 0, Math.PI / 2), '#ff4d4d', at(x, 0.2 * s, z, s, s * 0.85, s)));
  for (const [a, b, c] of [[0, 0.385, 0], [0.13, 0.33, 0.1], [-0.12, 0.32, 0.12]] as const) parts.push(paint(soft(0.042), '#ffffff', at(x + a * s, b * s, z + c * s, s)));
}
function shell(parts: Geo[], x: number, z: number, s: number, color: string): void {
  for (let i = -2; i <= 2; i++) parts.push(paint(soft(0.1), i % 2 ? '#ffffff' : color, turned(-0.5, 0, i * 0.35, x + i * 0.075 * s, (0.13 - Math.abs(i) * 0.02) * s, z, s)));
}
function flag(parts: Geo[], x: number, z: number, s: number, color: string): void {
  parts.push(paint(post(0.035, 0.035, 1.2), '#fff6e6', at(x, 0.6 * s, z, s)));
  parts.push(paint(soft(0.07), '#ffd23f', at(x, 1.24 * s, z, s)));
  parts.push(paint(new THREE.ConeGeometry(0.2, 0.5, 3), color, turned(0, 0, -Math.PI / 2, x + 0.27 * s, 0.98 * s, z, s)));
}
function fence(parts: Geo[], hx: number, z: number, a: string, b: string): void {
  for (let i = -3; i <= 3; i++) {
    if (Math.abs(i) < 1) continue;
    const x = i * hx * 0.17;
    parts.push(paint(new THREE.BoxGeometry(0.1, 0.42, 0.1), a, at(x, 0.21, z)));
    parts.push(paint(soft(0.075), a, at(x, 0.44, z)));
    if (i !== -1 && i !== 3) parts.push(paint(new THREE.BoxGeometry(hx * 0.17, 0.07, 0.05), b, at(x + hx * 0.085, 0.29, z)));
  }
}

function dress(parts: Geo[], T: Theme, hx: number, hz: number): void {
  const back = -hz * 0.97;
  switch (T.props) {
    case 'palms':
      palm(parts, T, -hx * 0.78, back, 0.95, 0.35);
      palm(parts, T, hx * 0.84, back, 0.8, -0.45);
      shell(parts, hx * 0.1, back, 1.5, '#ff9aa8');
      shell(parts, -hx * 0.24, back, 1.1, '#ffc46b');
      bush(parts, T, hx * 0.42, back, 0.8);
      shell(parts, -hx * 0.9, hz * 0.66, 1.3, '#8fd4ff');
      bush(parts, T, hx * 0.9, hz * 0.84, 0.7);
      shell(parts, -hx * 0.84, hz * 0.92, 1, '#ff9aa8');
      return;
    case 'snow':
      fir(parts, -hx * 0.8, back, 1);
      fir(parts, hx * 0.82, back, 0.86);
      fir(parts, hx * 0.58, back, 0.55);
      snowman(parts, hx * 0.06, back, 0.72);
      fence(parts, hx, -hz, '#ffffff', '#dcecff');
      parts.push(paint(soft(0.26), '#ffffff', at(-hx * 0.9, 0.06, hz * 0.7, 1.2, 0.7, 1)));
      parts.push(paint(soft(0.24), '#ffffff', at(hx * 0.92, 0.05, hz * 0.82, 1.2, 0.7, 1)));
      return;
    case 'sweets':
      lolly(parts, -hx * 0.78, back, 0.98, '#ff5f8f', '#ffd23a');
      lolly(parts, hx * 0.82, back, 0.86, '#38c8ff', '#ff8fc4');
      cupcake(parts, -hx * 0.28, back, 1.1, '#fff0f6');
      cupcake(parts, hx * 0.36, back, 0.95, '#a5f0d8');
      cupcake(parts, hx * 0.05, back, 0.8, '#ffd9a0');
      cupcake(parts, -hx * 0.9, hz * 0.72, 0.8, '#ffb3d2');
      cupcake(parts, hx * 0.92, hz * 0.84, 0.72, '#fff3a8');
      return;
    case 'royal':
      tree(parts, T, -hx * 0.76, -hz * 0.99, 1.0);
      tree(parts, T, hx * 0.8, back, 0.82);
      flag(parts, -hx * 0.42, back, 0.95, '#ff5a9a');
      flag(parts, hx * 0.34, back, 0.95, '#46b4ff');
      bush(parts, T, 0, back, 0.9);
      flag(parts, -hx * 0.93, hz * 0.72, 0.6, '#a672ff');
      flag(parts, hx * 0.88, hz * 0.9, 0.55, '#ff8d2e');
      return;
    default:
      tree(parts, T, -hx * 0.76, -hz * 0.99, 1.0);
      tree(parts, T, hx * 0.8, -hz * 0.96, 0.82);
      bush(parts, T, -hx * 0.3, back, 1.0);
      bush(parts, T, hx * 0.38, -hz * 0.98, 0.85);
      mushroom(parts, hx * 0.08, -hz * 0.95, 1.1);
      mushroom(parts, -hx * 0.91, hz * 0.62, 0.9);
      bush(parts, T, hx * 0.9, hz * 0.8, 0.75);
      bush(parts, T, -hx * 0.86, hz * 0.9, 0.65);
      fence(parts, hx, -hz, '#fff6e6', '#ffe7c2');
  }
}

const paintFall = (rgb: string): PaintFn => (x) => {
  x.fillStyle = `rgba(${rgb},.92)`;
  x.fillRect(0, 0, 64, 256);
  seed = 5;
  for (let i = 0; i < 46; i++) {
    x.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.6})`;
    const a = rnd() * 60, b = rnd() * 256, h = 16 + rnd() * 50;
    x.beginPath();
    x.roundRect(a, b, 3 + rnd() * 5, h, 4);
    x.fill();
    x.beginPath();
    x.roundRect(a, b - 256, 4, h, 2);
    x.fill();
  }
};

let islands = 0;
/** One island. `hx`, `hz` = half size of the lawn, `cells` = a pad for each. */
export class IslandView {
  readonly group = new THREE.Group();
  readonly theme: Theme;
  private readonly ripple = { value: new THREE.Vector4(0, 0, 9, 0) };
  private fall: THREE.CanvasTexture | null = null;
  /** Parts that are not built yet: one of them fits into a frame. */
  private readonly todo: (() => void)[];
  private readonly names: string[];
  private readonly repaints: Repaints;

  constructor(repaints: Repaints, T: Theme, hx: number, hz: number, cells: readonly Spot[]) {
    this.theme = T;
    this.repaints = repaints;
    const id = ++islands;
    this.names = [`lawn${id}`, `fall${id}`];
    this.todo = [
      () => void this.group.add(lawnMesh(paintedTexture(repaints, this.names[0]!, 768, 1024, paintLawn(T, hx, hz, cells), [384, 512]), hx, hz, this.ripple)),
      () => this.addEarth(T, hx, hz),
      () => this.addThings(T, hx, hz),
    ];
  }
  /** Build one more part; true when the island is complete. */
  step(): boolean {
    this.todo.shift()?.();
    return !this.todo.length;
  }
  complete(): this {
    while (!this.step());
    return this;
  }
  private addEarth(T: Theme, hx: number, hz: number): void {
    seed = 101;
    const rim = ringGeo(hx, hz, [[0.0, 1.0, T.grass[2], 0], [-0.06, 1.035, T.grass[0], 0], [-0.27, 1.02, T.lip, 0], [-0.3, 0.97, T.lip, 0]], 96, false);
    const cliff = ringGeo(hx, hz, [[-0.2, 0.985, T.earth[0], 0.01], [-0.75, 0.95, T.earth[0], 0.04], [-1.0, 0.89, T.earth[1], 0.06], [-1.8, 0.7, T.earth[1], 0.12], [-2.6, 0.45, T.earth[2], 0.2], [-3.8, 0.03, T.earth[2], 0.05]], 30, true);
    this.group.add(new THREE.Mesh(mergeGeometries([rim, cliff]), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }
  private addThings(T: Theme, hx: number, hz: number): void {
    const parts: Geo[] = [];
    seed = 33;
    for (let i = 0; i < 26; i++) { // stones set in the cliff
      const a = 0.25 + rnd() * (Math.PI - 0.5), [x, z] = outline(a, hx, hz), k = rnd();
      parts.push(paint(new THREE.IcosahedronGeometry(0.1 + rnd() * 0.12, 0), k < 0.5 ? T.earth[0] : T.earth[2], at(x * (0.95 - k * 0.15), -0.55 - k * 0.9, z * (0.96 - k * 0.15), 1.3, 1, 1)));
    }
    for (const a of [0.55, 1.05, 2.0, 2.55]) { // hanging vines, icing drops or icicles
      const [x, z] = outline(a, hx, hz);
      const n = 4 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) parts.push(paint(soft(0.09 - i * 0.006), i % 2 ? T.leaf[1] : T.leaf[0], at(x * 1.02 + Math.sin(i * 1.7) * 0.05, -0.3 - i * 0.15, z * 1.02, 1, 1.2, 1)));
    }
    dress(parts, T, hx, hz);
    const [fx, fz] = outline(2.25, hx, hz);
    for (const [r, x, y, z] of [[0.17, -0.16, 0, 0], [0.23, 0.08, 0.02, 0.04], [0.15, 0.3, -0.02, 0]] as const) parts.push(paint(soft(r), '#ffffff', at(fx * 1.02 + x, -0.08 + y, fz * 1.015 + z * 0.7, 1, 0.6, 0.7)));
    this.group.add(new THREE.Mesh(mergeGeometries(parts), candyMaterial()));

    this.fall = paintedTexture(this.repaints, this.names[1]!, 64, 256, paintFall(T.fall), [32, 128]);
    this.fall.wrapT = THREE.RepeatWrapping;
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 3.4), new THREE.MeshBasicMaterial({ map: this.fall, transparent: true, side: THREE.DoubleSide }));
    fall.position.set(fx * 1.03, -1.76, fz * 1.02);
    fall.rotation.y = -0.45;
    this.group.add(fall);
  }
  /** A wave runs through the grass from (x, z). */
  thump(x: number, z: number, power = 1): void {
    this.ripple.value.set(x, z, 0, power);
  }
  update(dt: number): void {
    this.ripple.value.z += dt;
    if (this.fall) this.fall.offset.y = (this.fall.offset.y + dt * 0.9) % 1;
  }
  dispose(): void {
    for (const n of this.names) this.repaints.release(n);
    disposeAll(this.group);
  }
}
export function disposeAll(o: THREE.Object3D): void {
  o.traverse((x) => {
    if (!(x instanceof THREE.Mesh)) return;
    (x.geometry as Geo).dispose();
    const m = x.material as THREE.MeshBasicMaterial;
    m.map?.dispose();
    m.dispose();
  });
}

/** The little island in the distance: where the journey goes next. */
export function createIslet(T: Theme, s = 1): THREE.Mesh {
  const parts = [paint(new THREE.CylinderGeometry(1, 0.9, 0.22, 14), T.grass[0]), paint(new THREE.ConeGeometry(0.92, 1.3, 9), T.earth[1], new THREE.Matrix4().makeRotationX(Math.PI).setPosition(0, -0.75, 0))];
  seed = 9;
  if (T.props === 'palms') palm(parts, T, -0.2, -0.1, 0.85, 0.3);
  else if (T.props === 'snow') fir(parts, -0.2, -0.1, 0.9);
  else if (T.props === 'sweets') lolly(parts, -0.2, -0.1, 0.85, '#ff5f8f', '#ffd23a');
  else tree(parts, T, -0.25, -0.1, 0.85);
  if (T.props === 'royal') flag(parts, 0.45, 0.1, 0.8, '#ff5a9a');
  else bush(parts, T, 0.45, 0.15, 0.8);
  const m = new THREE.Mesh(mergeGeometries(parts), candyMaterial());
  m.scale.setScalar(s);
  return m;
}

// ---------------------------------------------------------------- clouds

/** All clouds are instances of one billboard: the cloud sea is a single draw call. */
export class Clouds {
  private readonly list: { x: number; y: number; z: number; s: number; speed: number }[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private readonly tint = new THREE.Color();
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly home: number[];
  /** Extra sideways speed while the camera travels to the next island. */
  wind = 0;

  constructor(scene: THREE.Object3D, repaints: Repaints) {
    seed = 77;
    const add = (x: number, y: number, z: number, s: number, speed: number): void => void this.list.push({ x, y, z, s, speed });
    // the cloud sea far below is drawn first, so the island always sits in front of it
    for (let i = 0; i < 30; i++) add((rnd() - 0.5) * 24, -7.5 - rnd() * 2.5, -10 + i * 0.7 + rnd(), 3 + rnd() * 2.6, 0.14 + rnd() * 0.18);
    for (let i = 0; i < 9; i++) add((i % 2 ? 1 : -1) * (3.6 + rnd() * 2.4), -3.4 - rnd() * 1.4, -4 + i * 1.25, 1.6 + rnd() * 1.2, 0.24 + rnd() * 0.2);
    for (let i = 0; i < 6; i++) add((rnd() - 0.5) * 12, -1 + rnd() * 1.6, -11 - rnd() * 4, 2 + rnd() * 1.6, 0.1);
    this.list.sort((a, b) => a.z - b.z);
    this.home = this.list.map((c) => c.x);
    this.mat = new THREE.MeshBasicMaterial({ map: paintedTexture(repaints, 'cloud', 256, 160, paintCloud, [120, 100]), transparent: true, opacity: 0.95, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.6, 1), this.mat, this.list.length);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  setTheme(T: Theme): void {
    this.tint.set(T.cloud);
  }
  get object(): THREE.Object3D {
    return this.mesh;
  }
  /** Back to where they were at first: the same seed gives the same picture. */
  reset(): void {
    this.list.forEach((c, i) => (c.x = this.home[i]!));
    this.mat.color.copy(this.tint);
  }
  update(dt: number, camQ: THREE.Quaternion): void {
    this.mat.color.lerp(this.tint, 1 - Math.exp(-dt * 4));
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i]!;
      c.x += (c.speed + this.wind * (0.4 + c.s * 0.12)) * dt;
      if (c.x > 13) c.x -= 26;
      if (c.x < -13) c.x += 26;
      this.mesh.setMatrixAt(i, this.m.compose(this.p.set(c.x, c.y, c.z), camQ, this.s.set(c.s, c.s, 1)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export function addLights(scene: THREE.Object3D): void {
  scene.add(new THREE.HemisphereLight('#f6fbff', '#ffd2c4', 2.2));
  const d = new THREE.DirectionalLight('#fff1d6', 1.55);
  d.position.set(-3.5, 6.5, 7);
  scene.add(d);
}
