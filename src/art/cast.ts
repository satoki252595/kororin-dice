// CAST: the six die creatures and the King. All geometry is made in code.
// Units: one board cell is 1.0 wide. A die stands on y=0, its face looks to +z, its number is on top.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type V3 = [number, number, number];
type Geo = THREE.BufferGeometry;

export const DIE = { w: 0.82, h: 0.66, d: 0.74, r: 0.2, lean: -0.13 };

// index = die value (0 -> number 1)
export interface Species {
  id: string;
  name: string;
  ink: string;
  body: string;
  shade: string;
  line: string;
  pip: string;
  rim: string;
}
export const SPECIES: readonly Species[] = [
  { id: 'piyo', ink: '#8a4208', name: 'ぴよ', body: '#ffd632', shade: '#ffab14', line: '#8a4a06', pip: '#7a3d0c', rim: '#fff3a8' },
  { id: 'usa', ink: '#ee3575', name: 'うさ', body: '#fffaf4', shade: '#f8dcee', line: '#8a5a86', pip: '#f0447a', rim: '#ffffff' },
  { id: 'nyan', ink: '#d84a0c', name: 'にゃん', body: '#ff8d2e', shade: '#f4661c', line: '#7c2a0c', pip: '#ffffff', rim: '#ffd09a' },
  { id: 'buu', ink: '#d6246a', name: 'ぶう', body: '#ff7fae', shade: '#f04c8c', line: '#86194a', pip: '#ffffff', rim: '#ffd0e2' },
  { id: 'pao', ink: '#1560c8', name: 'ぱお', body: '#46b4ff', shade: '#2474e0', line: '#0f3f86', pip: '#ffffff', rim: '#bfe8ff' },
  { id: 'ryuu', ink: '#5a2ec4', name: 'りゅう', body: '#a672ff', shade: '#6c41d6', line: '#37187e', pip: '#ffffff', rim: '#dcc8ff' },
];
export const PIPS: readonly (readonly [number, number][])[] = [[[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [0, -1], [1, -1], [-1, 1], [0, 1], [1, 1]]];

export const EYE = '#2b1638';
const C = new THREE.Color();

function bake(geo: Geo, color: string): Geo {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  C.set(color);
  for (let i = 0; i < n; i++) { a[i * 3] = C.r; a[i * 3 + 1] = C.g; a[i * 3 + 2] = C.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
/** Turn every triangle over. */
function flip(g: Geo): void {
  for (const name of ['position', 'normal', 'color']) {
    const a = (g.getAttribute(name) as THREE.BufferAttribute).array;
    for (let i = 0; i < a.length; i += 9) {
      for (let k = 0; k < 3; k++) {
        const t = a[i + 3 + k]!;
        a[i + 3 + k] = a[i + 6 + k]!;
        a[i + 6 + k] = t;
      }
    }
  }
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
export function part(geo: Geo, color: string, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]): Geo {
  const g = bake(geo, color);
  M.compose(new THREE.Vector3(...p), Q.setFromEuler(E.set(...r)), new THREE.Vector3(...s));
  g.applyMatrix4(M);
  if (s[0] * s[1] * s[2] < 0) flip(g); // mirrored: restore the winding
  return g;
}
// mesh detail: 1 on the board, lower for the crowd and the outline shells
let LOD = 1;
export const setDetail = (d: number): void => void (LOD = d);
const n = (x: number, min = 4): number => Math.max(min, Math.round(x * LOD));
export const sph = (r: number, a = 12, b = 9): Geo => new THREE.SphereGeometry(r, n(a, 6), n(b, 4));
const dome = (r: number, a = 12, b = 2): Geo => new THREE.SphereGeometry(r, n(a, 7), b, 0, Math.PI * 2, 0, Math.PI / 2);
const cone = (r: number, h: number, seg = 10): Geo => new THREE.ConeGeometry(r, h, seg < 6 ? seg : n(seg, 5));
export const cyl = (a: number, b: number, h: number, seg = 14): Geo => new THREE.CylinderGeometry(a, b, h, n(seg, 6));
export const arc = (r: number, tube: number, a = Math.PI, seg = 10): Geo => new THREE.TorusGeometry(r, tube, n(5, 3), n(seg, 5), a);
export const capsule = (r: number, l: number): Geo => new THREE.CapsuleGeometry(r, l, n(3, 2), n(9, 5));
const tube = (pts: V3[], r: number, seg = 16): Geo => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n(seg, 6), r, n(7, 4), false);

// rounded body with a top-to-bottom colour ramp (cheap ambient occlusion)
function body(sp: Species, seg: number): Geo {
  const g = bake(new RoundedBoxGeometry(DIE.w, DIE.h, DIE.d, seg, DIE.r), sp.body);
  const pos = g.getAttribute('position'), col = g.getAttribute('color');
  const lo = new THREE.Color(sp.shade), hi = new THREE.Color(sp.body);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.smoothstep(pos.getY(i), -DIE.h * 0.5, DIE.h * 0.12);
    C.copy(lo).lerp(hi, t);
    col.setXYZ(i, C.r, C.g, C.b);
  }
  g.translate(0, DIE.h / 2, 0);
  return g;
}

const FZ = DIE.d / 2, TOPY = DIE.h;

/**
 * Moods. Every face is in the geometry; the shader keeps the one the instance asks for, so a
 * creature can change its face without another draw call.
 */
export const CALM = 0, JOY = 1, WOW = 2, SAD = 3;
const MOODS = 4;
/** Geometry of one creature, sorted by the mood that shows it (0 = always, m + 1 = mood m). */
type Faces = Geo[][];

function face(out: Geo[], mood: number): void {
  const ey = 0.405, ex = 0.165;
  for (const d of [-1, 1]) {
    if (mood === JOY) {
      out.push(part(arc(0.068, 0.024), EYE, [d * ex, ey - 0.02, FZ + 0.01]));
    } else if (mood === SAD) {
      out.push(part(sph(0.07, 12, 9), EYE, [d * ex, ey - 0.02, FZ - 0.008], [0, 0, 0], [0.94, 1.1, 0.45]));
      out.push(part(sph(0.034, 8, 6), '#ffffff', [d * ex + 0.014, ey + 0.004, FZ + 0.026], [0, 0, 0], [1, 1, 0.5]));
      out.push(part(sph(0.02, 6, 4), '#bfe6ff', [d * ex - 0.022, ey - 0.055, FZ + 0.026], [0, 0, 0], [1.2, 1, 0.5]));
      out.push(part(capsule(0.014, 0.07), EYE, [d * ex, ey + 0.115, FZ + 0.004], [0, 0, d * 1.15], [1, 1, 0.6]));
    } else {
      const w = mood === WOW ? 1.14 : 1;
      out.push(part(sph(0.078, 14, 10), EYE, [d * ex, ey + (w - 1) * 0.08, FZ - 0.008], [0, 0, 0], [0.94 * w, 1.3 * w, 0.45]));
      out.push(part(sph(0.031, 8, 6), '#ffffff', [d * ex + 0.024, ey + 0.04, FZ + 0.028], [0, 0, 0], [w * w, w * w, 0.5]));
      out.push(part(sph(0.015, 6, 4), '#ffffff', [d * ex - 0.026, ey - 0.042, FZ + 0.028], [0, 0, 0], [1, 1, 0.5]));
    }
  }
}
function cheeks(out: Geo[], sp: Species): void {
  for (const d of [-1, 1]) out.push(part(sph(0.07, 12, 8), sp.id === 'buu' ? '#f0356f' : '#ff7a94', [d * 0.285, 0.27, FZ - 0.022], [0, d * 0.25, 0], [1.05, 0.62, 0.3]));
}
function smile(out: Geo[], mood: number, y = 0.3, z = FZ): void {
  if (mood === JOY) {
    out.push(part(new THREE.CircleGeometry(0.078, 14, Math.PI, Math.PI), '#6a1233', [0, y + 0.028, z + 0.012], [0, 0, 0], [1, 1.1, 1]));
    out.push(part(new THREE.CircleGeometry(0.042, 10), '#ff6f8c', [0, y - 0.025, z + 0.016], [0, 0, 0], [1, 0.6, 1]));
  } else if (mood === WOW) {
    out.push(part(new THREE.CircleGeometry(0.045, 14), '#6a1233', [0, y - 0.002, z + 0.012], [0, 0, 0], [0.85, 1.15, 1]));
  } else if (mood === SAD) {
    out.push(part(arc(0.036, 0.014, Math.PI, 8), EYE, [0, y - 0.022, z + 0.008]));
  } else {
    out.push(part(arc(0.042, 0.015, Math.PI, 8), EYE, [0, y + 0.018, z + 0.008], [0, 0, Math.PI]));
  }
}

// flat rounded plate lying on the top face: it is what says "this is a die"
function plate(w: number, d: number, r: number, color: string, y: number): Geo {
  const s = new THREE.Shape(), x = -w / 2, z = -d / 2;
  s.moveTo(x + r, z); s.lineTo(x + w - r, z); s.quadraticCurveTo(x + w, z, x + w, z + r); s.lineTo(x + w, z + d - r);
  s.quadraticCurveTo(x + w, z + d, x + w - r, z + d); s.lineTo(x + r, z + d); s.quadraticCurveTo(x, z + d, x, z + d - r);
  s.lineTo(x, z + r); s.quadraticCurveTo(x, z, x + r, z);
  return part(new THREE.ShapeGeometry(s, 5), color, [0, y, 0.012], [-Math.PI / 2, 0, 0]);
}
function pips(out: Geo[], sp: Species, v: number): void {
  const r = v === 0 ? 0.14 : v === 1 ? 0.092 : v === 2 ? 0.08 : v === 5 ? 0.07 : 0.078;
  const dx = v === 5 ? 0.17 : 0.145, dz = v === 5 ? 0.095 : 0.125;
  const color = v === 0 ? '#e8332a' : sp.ink;
  out.push(plate(0.58, 0.49, 0.17, sp.line, TOPY + 0.002));
  out.push(plate(0.535, 0.445, 0.15, '#fffdf4', TOPY + 0.006));
  for (const [px, pz] of PIPS[v]!) out.push(part(dome(r, 14, 2), color, [px * dx, TOPY + 0.006, pz * dz + 0.012], [0, 0, 0], [1, 0.25, 1]));
}

// bat wing, root at the origin, pointing to +x
function wing(): Geo {
  const s = new THREE.Shape();
  s.moveTo(0, 0.02); s.quadraticCurveTo(0.08, 0.46, 0.44, 0.46); s.quadraticCurveTo(0.33, 0.34, 0.39, 0.22);
  s.quadraticCurveTo(0.27, 0.23, 0.26, 0.08); s.quadraticCurveTo(0.15, 0.13, 0.08, -0.03); s.lineTo(0, 0.02);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false, curveSegments: n(8, 4) });
  g.translate(0, 0, -0.018);
  return g;
}

// parts that make the silhouette (these also get an outline)
function silhouette(v: number, sp: Species): Geo[] {
  const s: Geo[] = [];
  if (v === 0) { // chick: tuft of three feathers, two round wings, a tail
    s.push(part(capsule(0.05, 0.16), sp.body, [0, TOPY + 0.11, -0.25], [-0.15, 0, 0]));
    s.push(part(capsule(0.042, 0.12), sp.body, [-0.1, TOPY + 0.07, -0.25], [-0.1, 0, 0.6]));
    s.push(part(capsule(0.042, 0.12), sp.body, [0.1, TOPY + 0.07, -0.25], [-0.1, 0, -0.6]));
    for (const d of [-1, 1]) s.push(part(sph(0.17, 14, 10), '#ffb81c', [d * 0.43, 0.29, 0.02], [0, 0, d * 0.55], [0.55, 0.95, 0.85]));
  }
  if (v === 1) { // bunny: two tall ears
    for (const d of [-1, 1]) {
      s.push(part(capsule(0.092, 0.3), sp.body, [d * 0.19, TOPY + 0.17, -0.25], [-0.22, 0, -d * 0.2], [1, 1, 0.7]));
    }
    s.push(part(sph(0.12), sp.body, [0, 0.24, -FZ - 0.04]));
  }
  if (v === 2) { // cat: two triangle ears and a high curled tail
    for (const d of [-1, 1]) s.push(part(cone(0.165, 0.29, 4), sp.body, [d * 0.265, TOPY + 0.075, -0.19], [-0.08, d * 0.2, -d * 0.3], [1, 1, 0.62]));
    s.push(part(tube([[0.28, 0.1, -0.32], [0.55, 0.14, -0.32], [0.61, 0.38, -0.32], [0.52, 0.6, -0.32], [0.6, 0.79, -0.32]], 0.066, 20), sp.body));
    s.push(part(sph(0.08, 10, 8), '#fff1d8', [0.605, 0.8, -0.32]));
  }
  if (v === 3) { // piglet: soft drooping ears and a curly tail
    for (const d of [-1, 1]) {
      s.push(part(sph(0.17, 16, 12), sp.body, [d * 0.4, TOPY + 0.03, -0.12], [0, 0, d * 0.98], [0.78, 1.34, 0.36]));
      s.push(part(sph(0.11, 12, 9), sp.shade, [d * 0.42, TOPY + 0.015, -0.075], [0, 0, d * 0.98], [0.7, 1.35, 0.26]));
    }
    const pts: V3[] = [];
    for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 3.4; pts.push([0.42 + i * 0.008, 0.33 + Math.sin(a) * 0.08, -0.14 + Math.cos(a) * 0.08]); }
    s.push(part(tube(pts, 0.028, 30), sp.shade));
  }
  if (v === 4) { // elephant: huge fan ears, a trunk held up to one side
    for (const d of [-1, 1]) s.push(part(sph(0.255, 18, 12), sp.body, [d * 0.485, 0.43, -0.06], [0, d * 0.28, d * 0.12], [0.86, 1.04, 0.24]));
    s.push(part(capsule(0.03, 0.06), sp.body, [0, TOPY + 0.05, -0.27], [0, 0, 0.3]));
  }
  if (v === 5) { // little dragon: swept horns, scalloped wings, a spade tail
    for (const d of [-1, 1]) {
      s.push(part(cone(0.09, 0.34, 9), '#fff0c4', [d * 0.34, TOPY + 0.05, -0.27], [-0.5, 0, -d * 0.82]));
      s.push(part(wing(), '#ff8fd0', [d * 0.36, 0.27, -0.2], [0, d * 0.12, 0], [d * 0.72, 0.8, 1]));
    }
    s.push(part(tube([[0, 0.16, -0.34], [-0.28, 0.14, -0.44], [-0.5, 0.26, -0.34]], 0.07), sp.body));
    s.push(part(cone(0.1, 0.16, 4), '#ffd23f', [-0.53, 0.31, -0.31], [0, 0, 0.8], [1, 1, 0.45]));
  }
  return s;
}

function features(v: number, sp: Species): Faces {
  const out: Faces = Array.from({ length: MOODS + 1 }, () => []);
  const f = out[0]!;
  cheeks(f, sp);
  const inner = '#ff8fab';
  for (let mood = 0; mood < MOODS; mood++) {
    const m = out[mood + 1]!;
    face(m, mood);
    if (v === 0 && (mood === JOY || mood === WOW)) m.push(part(cone(0.062, 0.09, 4), '#e05a10', [0, 0.245, FZ + 0.02], [Math.PI / 2 + 0.55, 0, 0], [1.2, 1, 0.5]));
    if (v === 1) {
      smile(m, mood, 0.27);
      if (mood === CALM) m.push(part(new THREE.BoxGeometry(0.07, 0.055, 0.02), '#ffffff', [0, 0.245, FZ + 0.008]));
    }
    if (v === 2) {
      if (mood === SAD || mood === WOW) smile(m, mood, 0.29);
      else for (const d of [-1, 1]) m.push(part(arc(0.04, 0.014, Math.PI, 8), EYE, [d * 0.04, 0.318, FZ + 0.012], [0, 0, Math.PI]));
      if (mood === JOY) m.push(part(new THREE.CircleGeometry(0.05, 12, Math.PI, Math.PI), '#6a1233', [0, 0.278, FZ + 0.012]));
    }
    if (v === 3) smile(m, mood, 0.175, FZ - 0.015);
    if (v === 4 && mood !== CALM) smile(m, mood, 0.2, FZ - 0.02);
    if (v === 5) {
      smile(m, mood, 0.26);
      m.push(part(cone(0.026, 0.065, 6), '#ffffff', [0.035, mood === CALM ? 0.24 : 0.262, FZ + 0.012], [Math.PI, 0, 0]));
    }
  }
  if (v === 0) { // beak
    f.push(part(cone(0.085, 0.12, 4), '#ff8a1c', [0, 0.312, FZ + 0.035], [Math.PI / 2, 0, 0], [1.25, 1, 0.62]));
  }
  if (v === 1) {
    for (const d of [-1, 1]) f.push(part(capsule(0.047, 0.24), inner, [d * 0.197, TOPY + 0.178, -0.19], [-0.22, 0, -d * 0.2], [1, 1, 0.34]));
    f.push(part(sph(0.032, 8, 6), '#f0447a', [0, 0.335, FZ + 0.012], [0, 0, 0], [1.3, 0.9, 0.7]));
  }
  if (v === 2) {
    for (const d of [-1, 1]) {
      f.push(part(cone(0.085, 0.17, 4), '#ffd0c0', [d * 0.262, TOPY + 0.064, -0.13], [-0.08, d * 0.2, -d * 0.3], [1, 1, 0.3]));
      for (const k of [-1, 1]) f.push(part(new THREE.BoxGeometry(0.17, 0.014, 0.012), '#fff6e8', [d * 0.34, 0.31 + k * 0.038, FZ + 0.006], [0, d * 0.3, d * k * 0.18]));
    }
    f.push(part(sph(0.026, 8, 6), '#c8324a', [0, 0.343, FZ + 0.012], [0, 0, 0], [1.3, 0.9, 0.7]));
    for (const x of [-0.11, 0, 0.11]) f.push(part(capsule(0.022, 0.07), '#d4581a', [x, TOPY - 0.01, -0.29], [Math.PI / 2, 0, 0], [1, 1, 0.5]));
  }
  if (v === 3) {
    f.push(part(cyl(0.11, 0.12, 0.085, 18), '#ffa9c8', [0, 0.3, FZ + 0.025], [Math.PI / 2, 0, 0], [1.18, 1, 0.82]));
    for (const d of [-1, 1]) f.push(part(sph(0.027, 8, 6), '#a92a5e', [d * 0.048, 0.3, FZ + 0.068], [0, 0, 0], [0.8, 1.25, 0.4]));
  }
  if (v === 4) {
    for (const d of [-1, 1]) {
      f.push(part(sph(0.165, 14, 10), '#ff9fc4', [d * 0.495, 0.43, -0.01], [0, d * 0.28, d * 0.12], [0.82, 1.04, 0.2]));
      f.push(part(cone(0.034, 0.11, 7), '#fffdf2', [d * 0.1, 0.245, FZ + 0.03], [2.35, 0, -d * 0.25]));
    }
    f.push(part(tube([[0, 0.34, FZ - 0.05], [0, 0.26, FZ + 0.09], [0.02, 0.15, FZ + 0.17], [0.11, 0.13, FZ + 0.22], [0.17, 0.21, FZ + 0.22]], 0.062, 20), '#62c2ff'));
    f.push(part(sph(0.062, 8, 6), '#62c2ff', [0.17, 0.21, FZ + 0.22]));
  }
  if (v === 5) {
    for (const d of [-1, 1]) f.push(part(sph(0.02, 6, 4), '#4a1f9a', [d * 0.042, 0.335, FZ + 0.008]));
    f.push(part(sph(0.17, 12, 8), '#d9c2ff', [0, 0.085, FZ - 0.05], [0, 0, 0], [1.25, 0.6, 0.35]));
  }
  return out;
}

/** Mark which mood (0 = all) or which species a piece belongs to. */
export function tag(g: Geo, name: string, value: number): Geo {
  g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(value), 1));
  return g;
}
/** The dark outline: the same shape blown up along its normals and turned inside out. */
export function outlineOf(parts: Geo[], color: string, width: number): Geo {
  const g = mergeGeometries(parts);
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), col = g.getAttribute('color');
  C.set(color);
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nor.getX(i) * width, pos.getY(i) + nor.getY(i) * width, pos.getZ(i) + nor.getZ(i) * width);
    col.setXYZ(i, C.r, C.g, C.b);
  }
  flip(g);
  return g;
}
export const SHELL = 9;

/** One species: body, all faces and the outline in one geometry, so one draw call. */
function buildCreature(v: number): Geo {
  const sp = SPECIES[v]!;
  LOD = 0.8;
  const faces = features(v, sp);
  const solid = [body(sp, 3), ...silhouette(v, sp)];
  pips(solid, sp, v);
  const parts = [...solid, ...faces[0]!].map((g) => tag(g, 'aKind', 0));
  for (let m = 0; m < MOODS; m++) for (const g of faces[m + 1]!) parts.push(tag(g, 'aKind', m + 1));
  LOD = 0.65;
  parts.push(tag(outlineOf([body(sp, 2), ...silhouette(v, sp)], sp.line, 0.026), 'aKind', SHELL));
  return mergeVertices(mergeGeometries(parts), 1e-4);
}

/** Low-poly crowd: body, silhouette, two eyes, pips. All six species in one geometry. */
function buildMinis(): Geo {
  LOD = 0.42;
  const all: Geo[] = [];
  SPECIES.forEach((sp, v) => {
    const parts = [body(sp, 1), ...silhouette(v, sp)];
    for (const d of [-1, 1]) parts.push(part(sph(0.085, 6, 4), EYE, [d * 0.165, 0.4, FZ - 0.008], [0, 0, 0], [1, 1.3, 0.45]));
    parts.push(plate(0.56, 0.47, 0.16, '#fffdf4', TOPY + 0.006));
    const r = v === 0 ? 0.15 : 0.08;
    for (const [px, pz] of PIPS[v]!) parts.push(part(new THREE.CircleGeometry(r, 7), v === 0 ? '#e8332a' : sp.ink, [px * 0.15, TOPY + 0.012, pz * (v === 5 ? 0.1 : 0.13) + 0.012], [-Math.PI / 2, 0, 0]));
    for (const g of parts) all.push(tag(g, 'aKind', v + 1));
  });
  return mergeVertices(mergeGeometries(all), 1e-4);
}

/** 1 while portraits are rendered into a texture: three.js writes linear colours there. */
export const encode = { value: 0 };

/** Soft candy material: lambert, a warm rim and one glossy highlight. */
export function candyMaterial(creatures = false): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uEncode = encode;
    if (creatures) {
      // iFx.x = flash (below 0: step back), iFx.y = mood or, in the crowd, species
      s.vertexShader = 'attribute float aKind;\nattribute vec2 iFx;\nvarying vec3 vFx;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aKind > 0.5 && aKind < 8.5 && abs(aKind - 1.0 - mod(iFx.y, 8.0)) > 0.5) transformed = vec3(0.0);
        vFx = vec3(iFx.x, step(8.5, aKind), step(7.5, iFx.y));`);
      s.fragmentShader = 'varying vec3 vFx;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float luma = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.62, 0.05) * (0.12 + 1.05 * luma), vFx.z * 0.86);
        float up = max(vFx.x, 0.0), back = min(vFx.x, 0.0);
        diffuseColor.rgb *= vFx.y > 0.5 ? vec3(1.0 + up * 40.0, 1.0 + up * 40.0, 1.0 + up * 20.0) : vec3(1.0 + up * 1.6) + back * vec3(1.0, 0.9, 0.55);`);
    }
    s.fragmentShader = 'uniform float uEncode;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 vdir = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
      float rim = pow(1.0 - saturate(dot(normal, vdir)), 2.2);
      outgoingLight += vec3(1.0, 0.93, 0.82) * rim * 0.22;
      vec3 ldir = normalize(vec3(-0.45, 0.62, 0.62));
      float spec = pow(saturate(dot(reflect(-ldir, normal), vdir)), 26.0);
      outgoingLight += vec3(spec * 0.3);
      ${creatures ? 'if (vFx.y > 0.5) outgoingLight = diffuseColor.rgb;' : ''}
      if (uEncode > 0.5) outgoingLight = pow(max(outgoingLight, vec3(0.0)), vec3(1.0 / 2.2));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (creatures ? 'candy-cast' : 'candy');
  return m;
}

/** Added to the mood of an instance: the same creature in gold. */
export const GOLD = 8;

/** An instanced mesh with a matrix and (flash, mood) per creature. */
export class Herd {
  readonly mesh: THREE.InstancedMesh;
  private readonly fx: THREE.InstancedBufferAttribute;
  private readonly cap: number;

  constructor(scene: THREE.Object3D, geo: Geo, mat: THREE.Material, cap: number) {
    this.cap = cap;
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
    this.fx.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iFx', this.fx);
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
  begin(): void {
    this.mesh.count = 0;
  }
  add(matrix: THREE.Matrix4, flash: number, mood: number): void {
    const k = this.mesh.count;
    if (k >= this.cap) return;
    matrix.toArray(this.mesh.instanceMatrix.array, k * 16);
    this.fx.array[k * 2] = flash;
    this.fx.array[k * 2 + 1] = mood;
    this.mesh.count = k + 1;
  }
  end(): void {
    const k = this.mesh.count;
    this.mesh.visible = k > 0;
    if (!k) return;
    for (const [a, size] of [[this.mesh.instanceMatrix, 16], [this.fx, 2]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, k * size);
      a.needsUpdate = true;
    }
  }
}

/** Draws any number of creatures with six draw calls. Call begin(), add() per creature, end(). */
export class CreatureField {
  private readonly herds: Herd[];
  constructor(scene: THREE.Object3D, cap = 150) {
    const mat = candyMaterial(true);
    this.herds = SPECIES.map((_, v) => new Herd(scene, buildCreature(v), mat, cap));
  }
  begin(): void {
    for (const h of this.herds) h.begin();
  }
  add(v: number, mood: number, matrix: THREE.Matrix4, flash = 0): void {
    this.herds[v]!.add(matrix, flash, mood);
  }
  end(): void {
    for (const h of this.herds) h.end();
  }
}

/** The crowd of the great moments: one draw call for all of them. */
export class CrowdField {
  private readonly herd: Herd;
  constructor(scene: THREE.Object3D, cap = 200) {
    this.herd = new Herd(scene, buildMinis(), candyMaterial(true), cap);
  }
  begin(): void {
    this.herd.begin();
  }
  add(v: number, matrix: THREE.Matrix4): void {
    this.herd.add(matrix, 0, v);
  }
  end(): void {
    this.herd.end();
  }
}

// matrix for a creature standing at (x, y, z): squash about the feet, spin about the body centre
const _a = new THREE.Matrix4(), _q = new THREE.Quaternion(), _lean = new THREE.Matrix4().makeRotationX(DIE.lean);
export interface Pose {
  sx?: number;
  sy?: number;
  size?: number;
  yaw?: number;
  spin?: THREE.Vector3 | null;
  angle?: number;
  roll?: number;
}
export function poseMatrix(out: THREE.Matrix4, x: number, y: number, z: number, { sx = 1, sy = 1, size = 1, yaw = 0, spin = null, angle = 0, roll = 0 }: Pose = {}): THREE.Matrix4 {
  const h = DIE.h / 2;
  out.makeTranslation(x, y + h * size * sy, z);
  if (spin) out.multiply(_a.makeRotationFromQuaternion(_q.setFromAxisAngle(spin, angle)));
  if (yaw) out.multiply(_a.makeRotationY(yaw));
  if (roll) out.multiply(_a.makeRotationZ(roll));
  out.multiply(_a.makeScale(size * sx, size * sy, size * sx));
  out.multiply(_a.makeTranslation(0, -h, 0));
  out.multiply(_lean);
  return out;
}

/** The King's crowns (title, hand, island): one draw call. Any species wears it, huge. */
export class Crowns {
  private readonly herd: Herd;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  constructor(scene: THREE.Object3D) {
    this.herd = new Herd(scene, buildCrown(), candyMaterial(true), 4);
  }
  begin(): void {
    this.herd.begin();
  }
  add(x: number, y: number, z: number, size: number, rx = 0, ry = 0, rz = 0): void {
    this.herd.add(this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), this.s.setScalar(size)), 0, 0);
  }
  end(): void {
    this.herd.end();
  }
}
function buildCrown(): Geo {
  LOD = 1;
  const parts = [part(cyl(0.3, 0.27, 0.13, 30), '#ffcc22', [0, 0.065, 0]),
    part(new THREE.TorusGeometry(0.278, 0.032, 8, 36), '#fff0a0', [0, 0.008, 0], [Math.PI / 2, 0, 0])];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + Math.PI / 2, x = Math.cos(a) * 0.27, z = Math.sin(a) * 0.27;
    parts.push(part(cone(0.085, 0.22, 4), '#ffcc22', [x, 0.22, z], [0, -a, 0]));
    parts.push(part(sph(0.05, 10, 8), i % 2 ? '#ff3d7f' : '#35d6ff', [x, 0.345, z]));
    parts.push(part(sph(0.042, 8, 6), i % 2 ? '#35d6ff' : '#ff3d7f', [Math.cos(a + 0.52) * 0.3, 0.07, Math.sin(a + 0.52) * 0.3], [0, 0, 0], [1, 1.3, 1]));
  }
  return mergeVertices(mergeGeometries([...parts.map((g) => tag(g, 'aKind', 0)), tag(outlineOf(parts.map((g) => g.clone().deleteAttribute('aKind')), '#8a4a06', 0.016), 'aKind', SHELL)]), 1e-4);
}

