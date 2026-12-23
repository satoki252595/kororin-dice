/**
 * What an island twist puts on the board: ice, mushrooms, pinwheels, the wind cloud, candy, and
 * the boulders of the flags. All kinds are one geometry (like the crowd in cast.ts), so however
 * many stand there they are one draw call.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { arc, candyMaterial, capsule, cyl, EYE, Herd, outlineOf, part, setDetail, sph, tag } from './cast';

type Geo = THREE.BufferGeometry;
/** Order = number in the shader. */
const KINDS = ['ice', 'mush', 'stick', 'wheel', 'cloud', 'candy', 'rock'] as const;
export type PieceKind = (typeof KINDS)[number];

const hex = (r: number, h: number): Geo => new THREE.CylinderGeometry(r, r * 1.04, h, 6);
const crystal = (h: number): Geo => new THREE.ConeGeometry(0.055, h, 5);

/** [solid parts, outline colour, outline width] */
function parts(kind: PieceKind): [Geo[], string, number] {
  switch (kind) {
    case 'ice': {
      const out = [part(hex(0.57, 0.07), '#ffffff', [0, 0.035, 0], [0, 0, 0]), part(hex(0.5, 0.03), '#a5e6ff', [0, 0.065, 0])];
      // crystals at the front corners, beside the feet: they are seen under every creature
      for (const [x, z, h, lean] of [[-0.47, 0.3, 0.3, 0.3], [-0.37, 0.42, 0.19, 0.15], [0.47, 0.3, 0.26, -0.3], [0.36, 0.43, 0.17, -0.15]] as const) out.push(part(crystal(h), '#d9f6ff', [x, 0.05 + h / 2, z], [0.12, 0, lean]));
      return [out, '#3f8fd6', 0.02];
    }
    case 'mush': {
      const cap = new THREE.SphereGeometry(0.46, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const out = [part(cyl(0.19, 0.24, 0.42, 16), '#fff2dc', [0, 0.21, 0]), part(cap, '#ff6a5a', [0, 0.36, 0], [0, 0, 0], [1, 0.92, 1]), part(cyl(0.45, 0.4, 0.05, 22), '#ffd9b8', [0, 0.35, 0])];
      for (const [a, e, r] of [[1.57, 0.95, 0.1], [0.35, 0.75, 0.085], [2.8, 0.75, 0.085], [4.7, 0.5, 0.09], [1.0, 0.25, 0.07], [2.2, 0.28, 0.065]] as const) {
        out.push(part(sph(r, 10, 7), '#fff6e0', [Math.cos(a) * Math.cos(e) * 0.45, 0.36 + Math.sin(e) * 0.42, Math.sin(a) * Math.cos(e) * 0.45], [0, 0, 0], [1, 0.8, 1]));
      }
      for (const d of [-1, 1]) out.push(part(arc(0.035, 0.012), '#8a5a4a', [d * 0.085, 0.2, 0.225], [0, 0, Math.PI]));
      return [out, '#8a2430', 0.024];
    }
    case 'stick':
      return [[part(cyl(0.035, 0.045, 0.98, 10), '#ffffff', [0, 0.49, 0]), part(cyl(0.2, 0.25, 0.1, 16), '#ffb3d2', [0, 0.05, 0])], '#8a3a6a', 0.02];
    case 'wheel': {
      // the middle is the origin; it turns about z
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.quadraticCurveTo(0.02, 0.42, 0.34, 0.44);
      s.quadraticCurveTo(0.4, 0.2, 0, 0);
      const out: Geo[] = [];
      for (let i = 0; i < 4; i++) out.push(part(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 6 }), i % 2 ? '#ffffff' : i ? '#ffa6cf' : '#ff5fa0', [0, 0, 0], [0, 0, (i * Math.PI) / 2]));
      out.push(part(sph(0.075, 12, 8), '#ffd21f', [0, 0, 0.045]));
      return [out, '#8a3a6a', 0.018];
    }
    case 'cloud': {
      const out: Geo[] = [];
      for (const [x, y, r] of [[-0.24, 0, 0.2], [0, 0.07, 0.27], [0.25, 0, 0.19], [0.06, -0.07, 0.2], [-0.12, -0.08, 0.18]] as const) out.push(part(sph(r, 16, 12), '#ffffff', [x, y, 0], [0, 0, 0], [1, 1, 0.75]));
      for (const d of [-1, 1]) {
        out.push(part(sph(0.032, 8, 6), EYE, [0.03 + d * 0.09, 0.06, 0.205], [0, 0, 0], [0.9, 1.3, 0.4]));
        out.push(part(sph(0.045, 8, 6), '#ffa6c4', [0.03 + d * 0.16, -0.01, 0.19], [0, 0, 0], [1.1, 0.7, 0.3]));
      }
      out.push(part(arc(0.03, 0.011, Math.PI, 8), EYE, [0.03, 0.02, 0.21], [0, 0, Math.PI]));
      return [out, '#5a86c8', 0.022];
    }
    case 'candy': {
      const out = [part(cyl(0.55, 0.56, 0.07, 28), '#ffffff', [0, 0.035, 0])], colors = ['#ff6fae', '#ffd632', '#6fe0b0'];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, g = new THREE.RingGeometry(0.1, 0.52, 4, 3, a, Math.PI / 6);
        // a swirl: the further out, the more it is turned
        const p = g.getAttribute('position');
        for (let k = 0; k < p.count; k++) {
          const x = p.getX(k), y = p.getY(k), t = Math.hypot(x, y) * 1.5;
          p.setXY(k, x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t));
        }
        out.push(part(g, i % 2 ? '#fffaf0' : colors[(i / 2) % 3]!, [0, 0.075, 0], [-Math.PI / 2, 0, 0]));
      }
      return [out, '#b0427a', 0.02];
    }
    case 'rock': {
      const out = [part(new THREE.IcosahedronGeometry(0.36, 1), '#a9adb8', [0, 0.24, 0], [0.3, 0.4, 0], [1.05, 0.82, 0.95]), part(new THREE.IcosahedronGeometry(0.17, 1), '#c2c6cf', [0.24, 0.12, 0.2], [0, 1, 0], [1, 0.8, 1])];
      for (const d of [-1, 0, 1]) out.push(part(capsule(0.022, 0.12), '#5fbf3a', [-0.12 + d * 0.05, 0.58, 0.02], [0, 0, -d * 0.45]));
      return [out, '#4a4e60', 0.022];
    }
  }
}

function build(): Geo {
  setDetail(0.8);
  const all = KINDS.flatMap((kind, i) => {
    const [solid, line, width] = parts(kind);
    return [...solid.map((g) => tag(g, 'aKind', i + 1)), tag(outlineOf(parts(kind)[0], line, width), 'aKind', i + 1)];
  });
  return mergeVertices(mergeGeometries(all), 1e-4);
}

export class Pieces {
  private readonly herd: Herd;
  constructor(scene: THREE.Object3D, cap = 24) {
    this.herd = new Herd(scene, build(), candyMaterial(true), cap);
  }
  begin(): void {
    this.herd.begin();
  }
  add(kind: PieceKind, matrix: THREE.Matrix4, flash = 0): void {
    this.herd.add(matrix, flash, KINDS.indexOf(kind));
  }
  end(): void {
    this.herd.end();
  }
}
