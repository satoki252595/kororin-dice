/**
 * The demo's three.js scene: a floating island, 45 instanced rounded cubes with one soft shadow
 * light, a tilted camera that always shows the whole board. Drawing only; it reads the sim.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { GameRect, Repaints } from '../shell';
import { COLS, COUNT, FACE_DIR, ROLL_TICKS, ROWS, rightOf, type DemoState } from '../sim/demo';
import { ATLAS, FACES, paintFaces, paintSky } from './art';

const SIZE = 0.86;
const COLORS = ['#ff8f7a', '#ffd25e', '#7fd98a', '#79c8ff', '#d9a4ff'].map((c) => new THREE.Color(c));
const PUFFS = 48;

/** World place of a cell: the board is centred on the island. */
const cellX = (c: number): number => c - (COLS - 1) / 2;
const cellZ = (r: number): number => r - (ROWS - 1) / 2;

interface Puff {
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
}

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly info = { calls: 0, triangles: 0 };
  /** Camera swing while the finger drags, radians. */
  yaw = 0;
  /** Which die hops with joy, per die: 1 right after landing, falling to 0. */
  readonly joy = new Float32Array(COUNT);
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 1, 80);
  private readonly sun = new THREE.DirectionalLight('#fff3d6', 2.6);
  private readonly dice: THREE.InstancedMesh;
  private readonly puffMesh: THREE.InstancedMesh;
  private puffs: Puff[] = [];
  private readonly sea: THREE.Mesh;
  private distance = 20;

  // scratch objects: nothing is allocated per frame
  private readonly m = new THREE.Matrix4();
  private readonly basis = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly arm = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SIZE / 2);

  constructor(canvas: HTMLCanvasElement, repaints: Repaints) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // the shell owns the canvas size; three.js draws in device pixels
    this.renderer.setPixelRatio(1);

    const texture = (name: string, w: number, h: number, paint: Parameters<Repaints['paintedCanvas']>[3], probe: readonly [number, number]): THREE.CanvasTexture => {
      const t: THREE.CanvasTexture = new THREE.CanvasTexture(repaints.paintedCanvas(name, w, h, paint, probe, () => (t.needsUpdate = true)));
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    this.scene.background = texture('sky', 16, 256, paintSky, [8, 128]);

    this.scene.add(new THREE.HemisphereLight('#dff4ff', '#8fc27a', 1.7));
    this.sun.position.set(-5, 11, 4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 2, far: 26 });
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);

    this.sea = this.buildIsland();

    const faces = texture('faces', ATLAS.w, ATLAS.h, paintFaces, [20, 20]);
    faces.anisotropy = 4;
    this.dice = new THREE.InstancedMesh(diceGeometry(), new THREE.MeshStandardMaterial({ map: faces, roughness: 0.45, metalness: 0 }), COUNT);
    this.dice.castShadow = this.dice.receiveShadow = true;
    this.dice.frustumCulled = false;
    this.dice.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < COUNT; i++) this.dice.setColorAt(i, COLORS[0]!);
    this.scene.add(this.dice);

    this.puffMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshStandardMaterial({ color: '#fff8e6', roughness: 1 }), PUFFS);
    this.puffMesh.frustumCulled = false;
    this.scene.add(this.puffMesh);
  }

  private buildIsland(): THREE.Mesh {
    const add = (g: THREE.BufferGeometry, color: string, y: number, x = 0, z = 0, cast = false): THREE.Mesh => {
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.95 }));
      m.position.set(x, y, z);
      m.receiveShadow = true;
      m.castShadow = cast;
      this.scene.add(m);
      return m;
    };
    add(new RoundedBoxGeometry(COLS + 0.9, 0.7, ROWS + 0.9, 5, 0.34), '#9bdc74', -SIZE / 2 - 0.35);
    add(new RoundedBoxGeometry(COLS + 0.7, 1.2, ROWS + 0.7, 5, 0.5), '#e9c48c', -SIZE / 2 - 0.95);
    // checked field: every second cell a little lighter
    const tiles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.44, 0.44, 0.02, 20), new THREE.MeshStandardMaterial({ color: '#b7ea8c', roughness: 1 }), COLS * ROWS);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) tiles.setMatrixAt(r * COLS + c, this.m.makeTranslation(cellX(c), -SIZE / 2 + 0.005, cellZ(r)));
    tiles.receiveShadow = true;
    this.scene.add(tiles);
    // little trees where the corners have no cells
    for (const [c, r, s] of [[0, 0, 1], [COLS - 1, 0, 0.85], [0, ROWS - 1, 0.7], [COLS - 1, ROWS - 1, 0.6]] as const) {
      add(new THREE.CylinderGeometry(0.09 * s, 0.13 * s, 0.7 * s, 8), '#a9713f', -SIZE / 2 + 0.35 * s, cellX(c), cellZ(r), true);
      add(new THREE.IcosahedronGeometry(0.48 * s, 2), '#5fbf62', -SIZE / 2 + 1.0 * s, cellX(c), cellZ(r), true);
      add(new THREE.IcosahedronGeometry(0.32 * s, 2), '#79d47a', -SIZE / 2 + 1.42 * s, cellX(c) + 0.08, cellZ(r) + 0.05, true);
    }
    // white foam ring, turning slowly
    const sea = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.16, 8, 64), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -2.1;
    this.scene.add(sea);
    return sea;
  }

  resize(rect: GameRect): void {
    this.renderer.setSize(rect.pixelWidth, rect.pixelHeight, false);
    this.camera.aspect = rect.width / rect.height;
    // the whole board in view at any shape of screen: fit its width, and its height on wide ones
    const v = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.distance = Math.max((COLS / 2 + 1.0) / (v * this.camera.aspect) + ROWS * 0.28, (ROWS / 2 + 1.6) / v);
    this.camera.updateProjectionMatrix();
  }

  /** The place on the board under a point of the canvas (0..1 across, 0..1 down), in cells. */
  pick(u: number, w: number): { c: number; r: number } | null {
    this.ray.setFromCamera(new THREE.Vector2(u * 2 - 1, 1 - w * 2), this.camera);
    const p = this.ray.ray.intersectPlane(this.ground, this.pos);
    return p ? { c: p.x + (COLS - 1) / 2, r: p.z + (ROWS - 1) / 2 } : null;
  }

  /** Where a cell is on the canvas, 0..1 (for tests and pointing hands). */
  project(c: number, r: number): { u: number; v: number } {
    this.camera.updateMatrixWorld();
    const p = new THREE.Vector3(cellX(c), SIZE / 2, cellZ(r)).project(this.camera);
    return { u: (p.x + 1) / 2, v: (1 - p.y) / 2 };
  }

  reset(): void {
    this.puffs = [];
    this.joy.fill(0);
    this.yaw = 0;
  }

  puff(c: number, r: number): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (this.puffs.length >= PUFFS) this.puffs.shift();
      this.puffs.push({ x: cellX(c), z: cellZ(r), vx: Math.cos(a), vz: Math.sin(a), age: 0 });
    }
  }

  /** Cosmetic motion, once per tick. */
  tick(): void {
    for (const p of this.puffs) p.age += 1 / 26;
    this.puffs = this.puffs.filter((p) => p.age < 1);
    for (let i = 0; i < COUNT; i++) this.joy[i] = Math.max(0, this.joy[i]! - 1 / 34);
  }

  /** The turn that puts `top` up and `front` to the camera. */
  private orient(top: number, front: number, out: THREE.Quaternion): void {
    const x = FACE_DIR[rightOf(top, front)]!;
    const y = FACE_DIR[top]!;
    const z = FACE_DIR[front]!;
    // rows are the die's own directions, so this maps them onto the world axes
    this.basis.set(x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1);
    out.setFromRotationMatrix(this.basis);
  }

  draw(s: DemoState, alpha: number, time: number): void {
    s.dice.forEach((d, i) => {
      const joy = this.joy[i]!;
      const hop = Math.abs(Math.sin(joy * Math.PI * 2)) * joy * 0.35;
      const breathe = 1 + 0.018 * Math.sin(time * 3 + i * 1.7) - 0.16 * Math.max(0, joy - 0.8) * 5;
      this.scale.set(1 / Math.sqrt(breathe), breathe, 1 / Math.sqrt(breathe));
      if (d.roll) {
        const { dx, dz, t, fromC, fromR, fromTop, fromFront } = d.roll;
        const k = Math.min(1, (t + alpha - 1) / ROLL_TICKS);
        const angle = (Math.PI / 2) * k * k * (3 - 2 * k);
        this.orient(fromTop, fromFront, this.q);
        this.axis.set(dz, 0, -dx);
        this.turn.setFromAxisAngle(this.axis, angle);
        this.q.premultiply(this.turn);
        // over the bottom edge: the centre swings round it (cells are a little wider than dice)
        this.arm.set((-dx * SIZE) / 2, SIZE / 2, (-dz * SIZE) / 2).applyQuaternion(this.turn);
        const slide = (1 - SIZE) * k;
        this.pos.set(cellX(fromC) + (dx * SIZE) / 2 + dx * slide + this.arm.x, -SIZE / 2 + this.arm.y, cellZ(fromR) + (dz * SIZE) / 2 + dz * slide + this.arm.z);
        this.scale.set(1, 1, 1);
      } else {
        this.orient(d.top, d.front, this.q);
        // squash along the world's up, whatever face that is
        this.scale.set(...this.localScale(d.top, breathe));
        this.pos.set(cellX(d.c), hop - (SIZE / 2) * (1 - breathe), cellZ(d.r));
      }
      this.dice.setMatrixAt(i, this.m.compose(this.pos, this.q, this.scale));
      this.dice.setColorAt(i, COLORS[d.kind]!);
    });
    this.dice.instanceMatrix.needsUpdate = true;
    this.dice.instanceColor!.needsUpdate = true;

    this.q.identity();
    for (let i = 0; i < PUFFS; i++) {
      const p = this.puffs[i];
      const a = p ? p.age + alpha / 26 : 1;
      const size = p ? Math.max(0, Math.sin(Math.min(1, a) * Math.PI)) : 0;
      this.pos.set(p ? p.x + p.vx * (0.4 + a * 0.45) : 0, -SIZE / 2 + 0.08 + a * 0.22, p ? p.z + p.vz * (0.4 + a * 0.45) : 0);
      this.puffMesh.setMatrixAt(i, this.m.compose(this.pos, this.q, this.scale.setScalar(size)));
    }
    this.puffMesh.instanceMatrix.needsUpdate = true;

    this.sea.scale.setScalar(1 + 0.025 * Math.sin(time * 1.3));
    const tilt = 0.96; // radians above the horizon
    const bob = Math.sin(time * 0.8) * 0.06;
    this.camera.position.set(Math.sin(this.yaw) * Math.cos(tilt) * this.distance, Math.sin(tilt) * this.distance + bob, Math.cos(this.yaw) * Math.cos(tilt) * this.distance);
    this.camera.lookAt(0, -0.4 + bob, 0.15);
    this.renderer.render(this.scene, this.camera);
    this.info.calls = this.renderer.info.render.calls;
    this.info.triangles = this.renderer.info.render.triangles;
  }

  private localScale(top: number, up: number): [number, number, number] {
    const side = 1 / Math.sqrt(up);
    const d = FACE_DIR[top]!;
    return [d[0] ? up : side, d[1] ? up : side, d[2] ? up : side];
  }
}

/** A rounded cube whose six sides show the six fields of the atlas (order +x -x +y -y +z -z). */
function diceGeometry(): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 4, 0.17);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (const { start, count, materialIndex = 0 } of g.groups) {
    const f = FACES[materialIndex]!;
    for (let i = start; i < start + count; i++) uv.setXY(i, (f.x + 2 + uv.getX(i) * (f.w - 4)) / ATLAS.w, 1 - (f.y + 2 + (1 - uv.getY(i)) * (f.h - 4)) / ATLAS.h);
  }
  g.clearGroups(); // one material: one draw call
  return g;
}
