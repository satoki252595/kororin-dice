/**
 * 28 accessories, made in the space of a creature (die: x +-0.41, y 0..0.66, z +-0.37; the face
 * looks to +z, the number is on top). Nothing lies over the number (|x| < 0.29, -0.21 < z < 0.23)
 * or over the eyes (y 0.31..0.50) except thin rims. What earns them: game/progress.ts.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { arc, candyMaterial, capsule, cyl, Herd, outlineOf, part, setDetail, SHELL, sph, tag } from './cast';

type Geo = THREE.BufferGeometry;
export type Slot = 'hat' | 'side' | 'neck' | 'face';
export interface Item { id: string; name: string; slot: Slot; build: () => Geo[] }

const cone = (r: number, h: number, s = 10): Geo => new THREE.ConeGeometry(r, h, s);
const tor = (r: number, t: number): Geo => new THREE.TorusGeometry(r, t, 6, 20);
function shape(pts: (s: THREE.Shape) => void, depth = 0.05): Geo {
  const s = new THREE.Shape(); pts(s);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, -depth / 2); return g;
}
const star = (R: number, r: number): Geo => shape((s) => { for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r : R; const x = Math.cos(a) * q, y = Math.sin(a) * q; if (i) s.lineTo(x, y); else s.moveTo(x, y); } });
const heart = (k: number): Geo => shape((s) => { s.moveTo(0, -k); s.bezierCurveTo(-1.5 * k, 0, -0.9 * k, 1.1 * k, 0, 0.45 * k); s.bezierCurveTo(0.9 * k, 1.1 * k, 1.5 * k, 0, 0, -k); });

// where each slot sits
const HY = 0.66, HZ = -0.27;            // back edge of the top
const SX = 0.34, SY = 0.66, SZ = 0.2;   // right front corner of the top
const NY = 0.085, NZ = 0.385;           // under the mouth
const EY = 0.405, EZ = 0.41;            // before the eyes

const flowerAt = (x: number, y: number, z: number, k: number, petal: string, eye = '#ffd21f'): Geo[] => {
  const out: Geo[] = [];
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + Math.PI / 2; out.push(part(sph(0.085 * k, 8, 6), petal, [x + Math.cos(a) * 0.095 * k, y + Math.sin(a) * 0.095 * k, z], [0, 0, 0], [1, 1, 0.45])); }
  out.push(part(sph(0.06 * k, 8, 6), eye, [x, y, z + 0.04 * k], [0, 0, 0], [1, 1, 0.6])); return out;
};
const bow = (x: number, y: number, z: number, k: number, c: string, knot: string): Geo[] => [
  part(cone(0.11 * k, 0.17 * k, 10), c, [x - 0.095 * k, y, z], [0, 0, -Math.PI / 2], [1, 1, 0.5]),
  part(cone(0.11 * k, 0.17 * k, 10), c, [x + 0.095 * k, y, z], [0, 0, Math.PI / 2], [1, 1, 0.5]),
  part(sph(0.055 * k, 8, 6), knot, [x, y, z + 0.02])];

export const ITEMS: Item[] = [
  { id: 'hanakazari', name: 'はなかざり', slot: 'side', build: () => flowerAt(SX, SY, SZ, 1.25, '#ff5fa8') },
  { id: 'ribon', name: 'あかい リボン', slot: 'side', build: () => bow(SX - 0.02, SY + 0.02, SZ, 1.25, '#ff2d55', '#ffd0da') },
  { id: 'clover', name: 'よつば', slot: 'side', build: () => [...[0, 1, 2, 3].map((i) => part(heart(0.085), '#22b455', [SX + Math.cos(i * Math.PI / 2 + Math.PI / 4) * 0.085, SY + Math.sin(i * Math.PI / 2 + Math.PI / 4) * 0.085, SZ], [0, 0, i * Math.PI / 2 - Math.PI / 4])), part(sph(0.03), '#c8ff8a', [SX, SY, SZ + 0.04])] },
  { id: 'heart', name: 'ハートピン', slot: 'side', build: () => [part(heart(0.13), '#ff3d7f', [SX, SY + 0.03, SZ], [0, 0, -0.3], [1, 1, 1.4]), part(sph(0.028), '#ffffff', [SX - 0.05, SY + 0.07, SZ + 0.05])] },
  { id: 'candy', name: 'ぺろぺろあめ', slot: 'side', build: () => [part(capsule(0.022, 0.2), '#ffffff', [SX - 0.02, SY - 0.02, SZ], [0, 0, -0.5]), part(cyl(0.14, 0.14, 0.06, 20), '#ff6fae', [SX + 0.05, SY + 0.13, SZ], [Math.PI / 2, 0, 0]), part(tor(0.085, 0.022), '#ffffff', [SX + 0.05, SY + 0.13, SZ + 0.035]), part(sph(0.032), '#ffffff', [SX + 0.05, SY + 0.13, SZ + 0.035])] },
  { id: 'chou', name: 'ちょうちょ', slot: 'side', build: () => [...[-1, 1].flatMap((d) => [part(sph(0.1, 10, 8), '#35d6ff', [SX + d * 0.09, SY + 0.11, SZ], [0, 0, -d * 0.5], [1, 0.8, 0.25]), part(sph(0.07, 8, 6), '#a672ff', [SX + d * 0.075, SY + 0.01, SZ], [0, 0, d * 0.5], [1, 0.8, 0.25])]), part(capsule(0.024, 0.12), '#2b1638', [SX, SY + 0.06, SZ + 0.02])] },

  { id: 'happa', name: 'はっぱ', slot: 'hat', build: () => [part(sph(0.17, 12, 8), '#3fbf4a', [0.04, HY + 0.11, HZ], [0, 0, 0.5], [1.25, 0.65, 0.25]), part(capsule(0.012, 0.22), '#1d7a2c', [0.04, HY + 0.11, HZ + 0.045], [0, 0, 0.5 - Math.PI / 2]), part(capsule(0.02, 0.07), '#8a5a2a', [-0.1, HY + 0.02, HZ], [0, 0, 0.7])] },
  { id: 'futaba', name: 'ふたば', slot: 'hat', build: () => [part(capsule(0.025, 0.12), '#2fa83c', [0, HY + 0.08, HZ]), ...[-1, 1].map((d) => part(sph(0.11, 12, 8), '#6fd83f', [d * 0.11, HY + 0.2, HZ], [0, 0, d * 0.45], [1.15, 0.7, 0.4]))] },
  { id: 'wakka', name: 'てんしの わっか', slot: 'hat', build: () => [part(tor(0.21, 0.04), '#ffe23a', [0, HY + 0.28, HZ], [Math.PI / 2 - 0.45, 0, 0])] },
  { id: 'tongari', name: 'おたんじょうぼうし', slot: 'hat', build: () => [part(cone(0.17, 0.36, 16), '#35d6ff', [0, HY + 0.18, HZ]), part(tor(0.125, 0.022), '#ffe23a', [0, HY + 0.1, HZ], [Math.PI / 2, 0, 0]), part(tor(0.065, 0.02), '#ff3d7f', [0, HY + 0.22, HZ], [Math.PI / 2, 0, 0]), part(sph(0.062), '#ff3d7f', [0, HY + 0.38, HZ])] },
  { id: 'mugiwara', name: 'むぎわらぼうし', slot: 'hat', build: () => [part(cyl(0.29, 0.3, 0.035, 24), '#f2cc6b', [0, HY + 0.05, HZ - 0.03], [0.25, 0, 0]), part(sph(0.17, 16, 10), '#f2cc6b', [0, HY + 0.08, HZ - 0.03], [0, 0, 0], [1, 0.85, 1]), part(cyl(0.172, 0.175, 0.055, 24), '#2474e0', [0, HY + 0.11, HZ - 0.03], [0.1, 0, 0])] },
  { id: 'beret', name: 'ベレーぼう', slot: 'hat', build: () => [part(sph(0.24, 16, 10), '#e0305a', [0.05, HY + 0.11, HZ], [0, 0, -0.25], [1.1, 0.48, 0.9]), part(capsule(0.022, 0.06), '#8a1234', [0.09, HY + 0.25, HZ], [0, 0, -0.3])] },
  { id: 'cook', name: 'コックぼう', slot: 'hat', build: () => [part(cyl(0.14, 0.13, 0.16, 18), '#ffffff', [0, HY + 0.08, HZ]), ...[-0.11, 0, 0.11].map((x, i) => part(sph(0.11, 12, 9), '#ffffff', [x, HY + 0.2 + (i === 1 ? 0.05 : 0), HZ])), part(cyl(0.142, 0.142, 0.035, 18), '#cfe4ff', [0, HY + 0.04, HZ])] },
  { id: 'majo', name: 'まじょぼうし', slot: 'hat', build: () => [part(cyl(0.28, 0.28, 0.035, 24), '#4a2a9a', [0, HY + 0.05, HZ]), part(cone(0.16, 0.32, 16), '#4a2a9a', [0.02, HY + 0.22, HZ], [0, 0, -0.18]), part(tor(0.135, 0.028), '#ffb800', [0, HY + 0.11, HZ], [Math.PI / 2, 0, 0])] },
  { id: 'silk', name: 'シルクハット', slot: 'hat', build: () => [part(cyl(0.25, 0.25, 0.035, 24), '#2b1638', [0, HY + 0.05, HZ]), part(cyl(0.15, 0.15, 0.27, 20), '#2b1638', [0, HY + 0.2, HZ]), part(cyl(0.154, 0.154, 0.06, 20), '#ff3d7f', [0, HY + 0.11, HZ])] },
  { id: 'propeller', name: 'プロペラ', slot: 'hat', build: () => [part(sph(0.15, 14, 8), '#ffd21f', [0, HY + 0.02, HZ], [0, 0, 0], [1, 0.65, 1]), part(capsule(0.018, 0.1), '#2b1638', [0, HY + 0.17, HZ]), ...[-1, 1].map((d) => part(sph(0.12, 12, 8), d < 0 ? '#ff3d7f' : '#35d6ff', [d * 0.13, HY + 0.25, HZ], [0, 0, 0], [1.15, 0.22, 0.55]))] },
  { id: 'sakuranbo', name: 'さくらんぼ', slot: 'hat', build: () => [...[-1, 1].flatMap((d) => [part(sph(0.095, 12, 9), '#e8142f', [d * 0.12, HY + 0.09, HZ]), part(sph(0.025), '#ffffff', [d * 0.12 - 0.035, HY + 0.13, HZ + 0.08]), part(capsule(0.012, 0.16), '#3f8f2a', [d * 0.065, HY + 0.23, HZ], [0, 0, d * 0.6])]), part(sph(0.07), '#3fbf4a', [0.05, HY + 0.33, HZ], [0, 0, 0.4], [1.4, 0.6, 0.3])] },
  { id: 'ichigo', name: 'いちご', slot: 'hat', build: () => [part(sph(0.16, 16, 12), '#ff2d4a', [0, HY + 0.13, HZ], [0, 0, 0], [1, 1.1, 0.9]), ...[0, 1, 2, 3, 4].map((i) => part(cone(0.04, 0.11, 6), '#2fa83c', [Math.cos(i * 1.256) * 0.07, HY + 0.29, HZ + Math.sin(i * 1.256) * 0.07], [Math.sin(i * 1.256) * 1.3, 0, -Math.cos(i * 1.256) * 1.3])), ...[[-0.07, 0.15], [0.06, 0.18], [0, 0.08], [0.09, 0.09], [-0.09, 0.07]].map(([x, y]) => part(sph(0.016, 6, 4), '#ffe23a', [x!, HY + y!, HZ + 0.145]))] },
  { id: 'hoshi', name: 'おほしさま', slot: 'hat', build: () => [part(capsule(0.014, 0.12), '#8a5a2a', [0, HY + 0.08, HZ]), part(star(0.19, 0.09), '#ffd21f', [0, HY + 0.31, HZ])] },

  { id: 'choutai', name: 'ちょうネクタイ', slot: 'neck', build: () => bow(0, NY, NZ, 1.2, '#e8142f', '#ffb3bd') },
  { id: 'suzu', name: 'すず', slot: 'neck', build: () => [part(cyl(0.012, 0.012, 0.6, 6), '#e8142f', [0, 0.14, NZ - 0.01], [0, 0, Math.PI / 2], [3, 1, 1]), part(sph(0.1, 14, 10), '#ffcc22', [0, NY - 0.005, NZ + 0.02]), part(sph(0.028), '#7a3d0c', [0, NY - 0.04, NZ + 0.11]), part(sph(0.026), '#fff6b0', [-0.04, NY + 0.035, NZ + 0.1])] },
  { id: 'muffler', name: 'マフラー', slot: 'neck', build: () => [part(capsule(0.065, 0.58), '#22b455', [0, 0.1, NZ - 0.03], [0, 0, Math.PI / 2]), ...[-0.2, 0, 0.2].map((x) => part(cyl(0.068, 0.068, 0.05, 12), '#ffffff', [x, 0.1, NZ - 0.03], [0, 0, Math.PI / 2])), part(capsule(0.055, 0.13), '#22b455', [0.24, 0.05, NZ + 0.04], [0, 0, 0.2], [1, 1, 0.6])] },
  { id: 'yodare', name: 'よだれかけ', slot: 'neck', build: () => [part(new THREE.CircleGeometry(0.17, 18, Math.PI, Math.PI), '#ffffff', [0, 0.17, NZ + 0.005], [0, 0, 0], [1.25, 1, 1]), part(arc(0.17, 0.02, Math.PI, 16), '#35d6ff', [0, 0.17, NZ + 0.01], [0, 0, Math.PI], [1.25, 1, 1]), part(heart(0.045), '#ff3d7f', [0, 0.08, NZ + 0.03])] },
  { id: 'medal', name: 'きんメダル', slot: 'neck', build: () => [...[-1, 1].map((d) => part(capsule(0.028, 0.15), d < 0 ? '#2474e0' : '#e8142f', [d * 0.07, 0.14, NZ], [0, 0, d * 0.75])), part(cyl(0.095, 0.095, 0.04, 20), '#ffcc22', [0, NY - 0.015, NZ + 0.02], [Math.PI / 2, 0, 0]), part(star(0.055, 0.026), '#fff6b0', [0, NY - 0.015, NZ + 0.05])] },

  { id: 'maru', name: 'まるめがね', slot: 'face', build: () => [...[-1, 1].map((d) => part(tor(0.115, 0.022), '#5a3a22', [d * 0.165, EY, EZ])), part(capsule(0.016, 0.05), '#5a3a22', [0, EY + 0.03, EZ], [0, 0, Math.PI / 2])] },
  { id: 'hoshimegane', name: 'ほしめがね', slot: 'face', build: () => { const ring = (x: number): Geo[] => { const out: Geo[] = []; for (let i = 0; i < 10; i++) { const p = (k: number) => { const a = k / 10 * Math.PI * 2 + Math.PI / 2, q = k % 2 ? 0.11 : 0.175; return new THREE.Vector2(x + Math.cos(a) * q, EY + Math.sin(a) * q); }; const a = p(i), b = p(i + 1), d = b.clone().sub(a); out.push(part(capsule(0.018, d.length()), '#ffb800', [(a.x + b.x) / 2, (a.y + b.y) / 2, EZ], [0, 0, Math.atan2(d.y, d.x) - Math.PI / 2])); } return out; }; return [...ring(-0.17), ...ring(0.17)]; } },
  { id: 'heartmegane', name: 'ハートめがね', slot: 'face', build: () => [-1, 1].flatMap((d) => { const k = 0.14, c = new THREE.CubicBezierCurve3(new THREE.Vector3(0, -k, 0), new THREE.Vector3(-1.5 * k, 0, 0), new THREE.Vector3(-0.9 * k, 1.1 * k, 0), new THREE.Vector3(0, 0.45 * k, 0)); const c2 = new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0.45 * k, 0), new THREE.Vector3(0.9 * k, 1.1 * k, 0), new THREE.Vector3(1.5 * k, 0, 0), new THREE.Vector3(0, -k, 0)); return [c, c2].map((q) => part(new THREE.TubeGeometry(q, 12, 0.022, 6), '#ff2d6a', [d * 0.17, EY + 0.01, EZ])); }) },
  { id: 'goggle', name: 'ゴーグル', slot: 'face', build: () => [part(capsule(0.028, 0.7), '#4a2a9a', [0, 0.585, 0.36], [0, 0, Math.PI / 2]), ...[-1, 1].flatMap((d) => [part(cyl(0.1, 0.1, 0.06, 18), '#ffb800', [d * 0.15, 0.585, 0.39], [Math.PI / 2, 0, 0]), part(cyl(0.068, 0.068, 0.07, 18), '#9fe8ff', [d * 0.15, 0.585, 0.395], [Math.PI / 2, 0, 0])])] },
];

/** Small things at the side and the neck are hard to see at this size. */
const BIGGER = 1.3;
function geoOf(it: Item): Geo {
  setDetail(1);
  const by = it.slot === 'side' ? new THREE.Vector3(SX, SY, SZ) : it.slot === 'neck' ? new THREE.Vector3(0, NY, NZ) : null;
  const grow = by && new THREE.Matrix4().makeTranslation(by).multiply(new THREE.Matrix4().makeScale(BIGGER, BIGGER, BIGGER)).multiply(new THREE.Matrix4().makeTranslation(by.negate()));
  const make = (): Geo[] => it.build().map((g) => (grow ? g.applyMatrix4(grow) : g));
  const parts = make();
  const solid = mergeGeometries(parts.map((g) => tag(g, 'aKind', 0)));
  // flat shapes (circles) have no inside-out twin worth drawing, the rest get the dark rim
  const shell = it.slot === 'face' ? null : tag(outlineOf(make(), '#3a1a4a', 0.018), 'aKind', SHELL);
  return mergeVertices(shell ? mergeGeometries([solid, shell]) : solid, 1e-4);
}

export const itemName = (id: string): string => ITEMS.find((i) => i.id === id)?.name ?? '';

/** One instanced mesh per item in use: at most 6 extra draw calls (one item per species). */
export class Wardrobe {
  /** Item id per species, '' = nothing. */
  on: string[] = ['', '', '', '', '', ''];
  private readonly herds = new Map<string, Herd>();
  private readonly scene: THREE.Object3D;
  private readonly m = new THREE.Matrix4();
  constructor(scene: THREE.Object3D) {
    this.scene = scene;
  }
  begin(): void {
    for (const h of this.herds.values()) h.begin();
  }
  /** Straight after the creature itself, with the same matrix. A crown takes the place of a hat. */
  wear(v: number, m: THREE.Matrix4, o: { id?: string; crowned?: boolean } = {}): void {
    const id = o.id ?? this.on[v]!, item = id ? ITEMS.find((i) => i.id === id) : undefined;
    if (!item || (o.crowned && item.slot === 'hat')) return;
    let h = this.herds.get(id);
    if (!h) this.herds.set(id, (h = new Herd(this.scene, geoOf(item), candyMaterial(true), 12)));
    // between the ears of うさ a hat sits higher
    h.add(v === 1 && item.slot === 'hat' ? this.m.makeTranslation(0, 0.08, 0).premultiply(m) : m, 0, 0);
  }
  end(): void {
    for (const h of this.herds.values()) h.end();
  }
}
