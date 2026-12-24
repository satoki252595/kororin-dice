/**
 * The flowers of the island: they collect petals and multiply its points. A flower has a face
 * (asleep as a bud, awake once it is open), leaves, and exactly as many petals as its number.
 * Two draw calls for all of them.
 */
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { arc, candyMaterial, capsule, cyl, EYE, Herd, outlineOf, part, setDetail, SHELL, sph, tag } from './cast';
import { colorOf } from './fx';

/** Height of the face above the lawn, and how far it leans to the camera. */
export const FACE_Y = 0.52;
const LEAN = -0.62;
const ASLEEP = 0, AWAKE = 1, LAUGH = 2;

function buildHead(): THREE.BufferGeometry {
  setDetail(1);
  const solid = [
    part(capsule(0.05, 0.36), '#3f9a3a', [0, 0.24, -0.06], [0.12, 0, 0]),
    part(sph(0.17, 12, 8), '#58c24a', [-0.2, 0.12, 0.06], [0, 0.3, 0.5], [1.3, 0.42, 0.7]),
    part(sph(0.17, 12, 8), '#58c24a', [0.2, 0.12, 0.06], [0, -0.3, -0.5], [1.3, 0.42, 0.7]),
  ];
  const disc = part(sph(0.2, 22, 14), '#ffd83a', [0, FACE_Y, 0.06], [LEAN, 0, 0], [1, 1, 0.5]);
  const ring = part(cyl(0.205, 0.205, 0.05, 24), '#ffb01f', [0, FACE_Y, 0.03], [LEAN + Math.PI / 2, 0, 0]);
  const faces = [[ASLEEP], [AWAKE], [LAUGH]].map(([m]) => {
    const f: THREE.BufferGeometry[] = [];
    for (const d of [-1, 1]) {
      if (m === ASLEEP) f.push(part(arc(0.03, 0.011, Math.PI, 8), EYE, [d * 0.075, 0.03, 0.1], [0, 0, Math.PI]));
      else if (m === LAUGH) f.push(part(arc(0.032, 0.013, Math.PI, 8), EYE, [d * 0.075, 0.015, 0.1]));
      else {
        f.push(part(sph(0.033, 10, 8), EYE, [d * 0.07, 0.025, 0.092], [0, 0, 0], [0.9, 1.3, 0.5]));
        f.push(part(sph(0.013, 6, 5), '#ffffff', [d * 0.07 + 0.01, 0.045, 0.108]));
      }
      f.push(part(sph(0.03, 8, 6), '#ff8a5c', [d * 0.125, -0.03, 0.075], [0, 0, 0], [1.1, 0.65, 0.4]));
    }
    if (m === LAUGH) f.push(part(new THREE.CircleGeometry(0.04, 12, Math.PI, Math.PI), '#8a2a20', [0, -0.018, 0.108]));
    else f.push(part(arc(0.024, 0.009, Math.PI, 8), EYE, [0, -0.028, 0.102], [0, 0, Math.PI]));
    const tilt = new THREE.Matrix4().makeRotationX(LEAN).setPosition(0, FACE_Y, 0.06);
    return f.map((g) => tag(g.applyMatrix4(tilt), 'aKind', m! + 1));
  });
  const shell = outlineOf([...solid.map((g) => g.clone()), ring.clone(), disc.clone()], '#2f5a2a', 0.02);
  return mergeVertices(mergeGeometries([...[...solid, disc, ring].map((g) => tag(g, 'aKind', 0)), ...faces.flat(), tag(shell, 'aKind', SHELL)]), 1e-4);
}

/** One petal, root at the origin, growing along +y; white, tinted per instance. */
function buildPetal(): THREE.BufferGeometry {
  setDetail(1);
  const inner = part(sph(0.5, 12, 8), '#ffffff', [0, 0.5, 0], [0, 0, 0], [0.62, 1, 0.24]);
  return mergeVertices(mergeGeometries([inner]), 1e-4);
}

export interface FlowerLook {
  x: number;
  z: number;
  /** Shown petals; fractions let a new one grow. */
  petals: number;
  open: boolean;
  /** 1 = laughing and swelling right now, falling to 0. */
  joy: number;
  /** Petals the aimed throw would add. */
  ghost: number;
  size: number;
  y?: number;
  cap?: number;
}

const CAP = 140;
export class FlowerField {
  private readonly heads: Herd;
  private readonly petals: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly base = new THREE.Matrix4();
  private readonly a = new THREE.Matrix4();

  constructor(scene: THREE.Object3D) {
    this.heads = new Herd(scene, buildHead(), candyMaterial(true), 8);
    this.petals = new THREE.InstancedMesh(buildPetal(), candyMaterial(), CAP);
    this.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.petals.setColorAt(0, colorOf('#ffffff'));
    this.petals.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.petals.frustumCulled = false;
    this.petals.count = 0;
    scene.add(this.petals);
  }
  begin(): void {
    this.heads.begin();
    this.petals.count = 0;
  }
  add(f: FlowerLook, t: number): void {
    const sway = Math.sin(t * 2 + f.x) * 0.06, big = f.size * (1 + f.joy * 0.28 + (f.open ? 0.12 + Math.sin(t * 4) * 0.02 : 0));
    this.base.makeRotationZ(sway).setPosition(f.x, f.y ?? 0, f.z);
    this.base.multiply(this.a.makeScale(big, big * (1 + Math.sin(t * 13) * 0.05 * f.joy), big));
    this.heads.add(this.base, f.joy * 0.25, f.joy > 0.25 || f.ghost > 0 ? LAUGH : f.open ? AWAKE : ASLEEP);
    const now = Math.min(f.petals + f.ghost, 24), n = Math.ceil(now), outer = Math.min(n, 11);
    for (let i = 0; i < n; i++) {
      const second = i >= 11, count = second ? n - 11 : outer, k = second ? i - 11 : i;
      const grow = Math.min(1, now - i), isGhost = i >= f.petals;
      // a bud holds its petals up and forward, an open flower spreads them flat
      const spin = f.open ? t * 0.35 : 0;
      const angle = count <= 2 && !f.open ? (k - (count - 1) / 2) * 0.9 : (k / Math.max(count, f.open ? 1 : 3)) * Math.PI * 2 + spin + (second ? 0.3 : 0);
      const lift = f.open ? 0.12 : 0.62;
      this.m.copy(this.base).multiply(this.a.makeTranslation(0, FACE_Y, second ? 0.0 : 0.035));
      this.m.multiply(this.a.makeRotationX(LEAN)).multiply(this.a.makeRotationZ(-angle)).multiply(this.a.makeTranslation(0, 0.13, 0)).multiply(this.a.makeRotationX(lift));
      const len = (second ? 0.46 : f.open ? 0.33 : 0.25) * grow * (isGhost ? 0.9 + Math.sin(t * 12) * 0.12 : 1), wide = Math.min(0.32, 2.4 / Math.max(6, count));
      this.m.multiply(this.a.makeScale(wide, len, 0.3));
      const j = this.petals.count;
      if (j >= CAP) break;
      this.petals.setMatrixAt(j, this.m);
      this.petals.setColorAt(j, colorOf(isGhost ? '#fff27a' : second ? '#ff3f94' : f.open ? (i % 2 ? '#ff5fa8' : '#ff86c0') : i % 2 ? '#ff9ccb' : '#ffb5d8'));
      this.petals.count = j + 1;
    }
  }
  end(): void {
    this.heads.end();
    this.petals.visible = this.petals.count > 0;
    this.petals.instanceMatrix.needsUpdate = true;
    this.petals.instanceColor!.needsUpdate = true;
  }
}
