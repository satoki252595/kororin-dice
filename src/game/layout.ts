/**
 * Where everything stands: the island fills every screen, the camera is tilted over it, and the
 * top and bottom strips belong to the score and the hand.
 */
import * as THREE from 'three';
import { DIE } from '../art/cast';
import type { GameRect } from '../shell';
import { CELLS, N, ROWS } from '../sim/core';

export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;
export const ease = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

interface CamView {
  e: number;
  ty: number;
  dist: number;
  off: number;
}
const FOV = 20;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

export class Layout {
  W = 375;
  H = 549;
  /** Row distance in cells; a tall phone spreads the rows so the island fills it. */
  dz = 1.14;
  top = 128;
  bottom = 106;
  safeTop = 0;
  safeBottom = 0;
  readonly hx = 3.14;
  readonly cells = CELLS.map((c) => ({ x: 0, z: 0, r: c.r, i: c.i }));
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);
  /** Title: the cast stands between these heights (px); 0 = the first visit, nothing below but a button. */
  liftNow = 0;
  homeFrom = 0;
  homeTo = 0;
  private readonly play: CamView = { e: 0.88, ty: 0.3, dist: 30, off: 0 };
  private readonly title: CamView = { e: 0.42, ty: 0.9, dist: 30, off: 0 };
  private readonly v = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  get hz(): number {
    return 3 * this.dz + 0.82;
  }
  get tall(): boolean {
    return this.H / this.W > 1.6;
  }

  /** Returns true when the rows moved, so the island must be built again. */
  resize(rect: GameRect): boolean {
    const { play, title, camera } = this;
    this.W = Math.max(1, rect.width);
    this.H = Math.max(1, rect.height);
    this.safeTop = rect.hud.y;
    this.safeBottom = rect.height - rect.hud.y - rect.hud.height;
    const { W, H } = this;
    this.top = Math.round(Math.max(clamp(H * 0.2, 118, 156), this.safeTop + 116));
    this.bottom = Math.round(Math.max(clamp(H * 0.185, 96, 146), this.safeBottom + 92));
    const ppu = Math.min((W - 12) / 6.68, (H - this.top - this.bottom) / 5.9);
    const avail = H - this.top - this.bottom;
    const old = this.dz;
    this.dz = clamp((avail / ppu - 1.02) / (6 * Math.sin(play.e)), 1.02, 1.36);
    for (const c of this.cells) {
      c.x = c.i - (ROWS[c.r]! - 1) / 2;
      c.z = (c.r - 3) * this.dz;
    }
    camera.aspect = W / H;
    play.dist = H / 2 / (ppu * 0.975 * TAN);
    play.off = 0;
    this.aim(play);
    const a = this.screenOf(0, DIE.h, -3 * this.dz - 0.4).y, b = this.screenOf(0, 0, 3 * this.dz + 0.45).y;
    play.off = (a + b) / 2 - (this.top + avail / 2);
    // title: lower and closer, the cast in front
    const room = this.homeTo - this.homeFrom;
    title.dist = H / 2 / (Math.min(W / 6.25, room > 0 ? room / 3.9 : H / 9.2) * TAN);
    title.off = 0;
    this.aim(title);
    title.off = room > 0 ? this.screenOf(0, 0, 2.75).y - this.homeTo : this.screenOf(0, 0, 1.2).y - H * 0.655;
    return Math.abs(old - this.dz) > 1e-4;
  }

  private aim(v: CamView): void {
    const c = this.camera;
    c.clearViewOffset();
    c.position.set(0, v.ty + Math.sin(v.e) * v.dist, Math.cos(v.e) * v.dist);
    c.lookAt(0, v.ty, 0);
    c.updateMatrixWorld();
    if (v.off) c.setViewOffset(this.W, this.H, 0, v.off, this.W, this.H);
    c.updateProjectionMatrix();
  }

  /** `mix` 0 = title, 1 = play; `lift` moves the island up (px); shake is sideways in cells. */
  setCamera(mix: number, zoom: number, lift: number, shakeX: number, shakeY: number): void {
    this.liftNow = lift;
    const m = ease(mix), { play, title } = this;
    this.aim({ e: lerp(title.e, play.e, m), ty: lerp(title.ty, play.ty, m), dist: lerp(title.dist, play.dist, m) * (1 - zoom), off: lerp(title.off, play.off, m) + lift + shakeY });
    this.camera.position.x += shakeX;
    this.camera.updateMatrixWorld();
  }

  screenOf(x: number, y: number, z: number): { x: number; y: number } {
    const v = this.v.set(x, y, z).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.W, y: ((1 - v.y) / 2) * this.H };
  }
  private cast(sx: number, sy: number): THREE.Ray {
    this.ndc.set((sx / this.W) * 2 - 1, -((sy / this.H) * 2 - 1));
    this.ray.setFromCamera(this.ndc, this.camera);
    return this.ray.ray;
  }
  /** The point at height `y` under a screen point. */
  worldAt(sx: number, sy: number, y: number): THREE.Vector3 | null {
    this.plane.constant = -y;
    return this.cast(sx, sy).intersectPlane(this.plane, new THREE.Vector3());
  }
  /** A point close to the camera, and the size of one screen px there: for things in the hand. */
  nearAt(sx: number, sy: number, dist: number, out: THREE.Vector3): number {
    const r = this.cast(sx, sy);
    const fwd = this.camera.getWorldDirection(this.v);
    out.copy(r.origin).addScaledVector(r.direction, dist / Math.max(0.2, r.direction.dot(fwd)));
    return (dist * TAN * 2) / this.H;
  }
  /** The cell under a screen point (aimed at the bodies, not at the feet), or -1. */
  cellAt(sx: number, sy: number, keep = -1): number {
    const p = this.worldAt(sx, sy, 0.45);
    if (!p) return -1;
    let best = -1, bd = 0.95;
    for (let i = 0; i < N; i++) {
      const c = this.cells[i]!;
      const d = Math.hypot(c.x - p.x, (c.z - p.z) / this.dz) - (i === keep ? 0.12 : 0);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }
  /** Middle of a die in the hand. */
  hand(slot: number): { x: number; y: number } {
    const gap = Math.min(112, this.W * 0.27);
    return { x: this.W / 2 + (slot - 1) * gap, y: this.H - this.safeBottom - (this.bottom - this.safeBottom) * 0.56 };
  }
}
