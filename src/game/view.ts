/**
 * The 3D stage: islands, creatures, flowers, hand and effects, and how each of them moves.
 * It knows no rules: the director (director.ts) tells it what happens and when.
 *
 * Time: `advance(dt)` moves everything, `draw()` only draws. All randomness is seeded, so the
 * same seed and the same number of steps give the same picture.
 */
import * as THREE from 'three';
import { ITEMS, Wardrobe } from '../art/accessories';
import { CALM, CreatureField, CrowdField, Crowns, DIE, GOLD, JOY, poseMatrix, SAD, SPECIES, WOW } from '../art/cast';
import { FACE_Y, FlowerField } from '../art/flowers';
import { Billboards, PARTY, Rings } from '../art/fx';
import { Pieces } from '../art/pieces';
import { Portraits, readPicture, takePicture, type FilmSource } from '../art/portraits';
import type { Raw } from './shot';
import { addLights, Clouds, createIslet, disposeAll, IslandView, KING_THEME, Shadows, Sky, THEMES } from '../art/world';
import type { GameRect, Repaints } from '../shell';
import { CELLS, F, N, rng, ROW_CELLS } from '../sim/core';
import type { Twist } from '../sim/types';
import { clamp, ease, Layout, lerp } from './layout';

type Act =
  | { type: 'roll'; t: number; dur: number; to: number; axis: THREE.Vector3; swapped: boolean }
  | { type: 'drop'; t: number; dur: number; height: number }
  | { type: 'swell'; t: number; dur: number; to?: { x: number; z: number } }
  | { type: 'slide'; t: number; dur: number; x0: number; z0: number; x1: number; z1: number; height: number };

interface Ent {
  v: number;
  x: number;
  y: number;
  z: number;
  size: number;
  sx: number;
  sy: number;
  angle: number;
  spin: THREE.Vector3 | null;
  mood: number;
  moodT: number;
  flash: number;
  phase: number;
  blink: number;
  land: number;
  act: Act | null;
  gold?: boolean;
}
interface Flyer {
  gold?: boolean;
  v: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  va: number;
  ang: number;
  age: number;
  life: number;
  size: number;
  flash: number;
  axis: THREE.Vector3;
  stay: boolean;
}
export interface FlowerState {
  cell: number;
  petals: number;
  shown: number;
  open: boolean;
  joy: number;
}
/** What the aimed die would do, straight from the core's own simulation. */
export interface Preview {
  cell: number;
  v: number;
  king: boolean;
  /** False while a chain is still running: only the die is shown. */
  known: boolean;
  pops: Set<number>;
  next: { i: number; to: number }[];
  petals: number[];
  /** Pinwheel and cloud: who will stand where. */
  moves: { from: number; to: number }[];
  /** Mushrooms that will bounce. */
  bounced: number[];
}

const KING_SIZE = 2.35;
const X_AXIS = new THREE.Vector3(1, 0, 0);

/** One head of a picture: in what the animal wears, or with the accessory `id`. */
export interface Head { v: number; id?: string; mood?: number; crown?: boolean }
export class View {
  readonly layout = new Layout();
  readonly renderer: THREE.WebGLRenderer;
  readonly portraits: Portraits;
  readonly parts: Billboards;
  readonly rings: Rings;
  T = 0;
  /** Calm motion for people who asked their phone for it. */
  calm = false;

  board: (Ent | null)[] = new Array<Ent | null>(N).fill(null);
  flowers: FlowerState[] = [];
  hand: number[] = [];
  /** Seconds since each die appeared in the hand. */
  handAge = [9, 9, 9];
  selected = 1;
  handOn = false;
  kingHand = -1;
  king: Ent | null = null;
  aim: Preview | null = null;
  /** Cells where the chosen die pops something; the others are a little darker. */
  lit: number[] = [];
  /** Of those: the long chains (a gold ring) and the short ones (a faint ring). */
  strong: number[] = [];
  faint: number[] = [];
  /** Creatures that found each other, ringed until this time (the very first throw). */
  family: { cells: number[]; until: number } | null = null;
  star = -1;
  /** What this island has of its own, and the boulders of the flags. */
  twist: Twist | null = null;
  rocks: number[] = [];
  /** Which dice of the hand are golden. */
  gold = [false, false, false];
  /** Level of the てん gift of each species: shown as a badge on every such creature. */
  power: number[] = [0, 0, 0, 0, 0, 0];
  /** The King of a lost run is smaller. */
  kingSize = KING_SIZE;
  /** The King goes to the middle of the island. */
  kingHome = false;
  /** Golden fire behind the thrown die. */
  blaze = false;
  /** The dice in the tray are for the last throw of the island: they glow. */
  lastDie = false;
  title = true;
  /** The dashed way of a thumb that shows how to throw. */
  hint: { slot: number; cell: number } | null = null;
  lift = 0;
  rays = 0;
  private raysNow = 0;
  private liftNow = 0;
  private shake = 0;
  private zoom = 0;
  private mix = 0;
  private theme = -1;
  private travel = 1;
  /** Time the shock rings still have to move: they move while they are drawn. */
  private ringDt = 0;

  private readonly repaints: Repaints;
  private readonly scene = new THREE.Scene();
  private readonly sky = new Sky();
  private readonly field: CreatureField;
  private readonly crowd: CrowdField;
  private readonly shadows: Shadows;
  private readonly clouds: Clouds;
  private readonly crowns: Crowns;
  private readonly pieces: Pieces;
  readonly wardrobe: Wardrobe;
  /** When each mushroom was touched last, and how fast and how far the pinwheels have turned. */
  private readonly touched = new Map<number, number>();
  private whirl = 0;
  private turn = 0;
  private cloudZ = 0;
  private readonly bloom: FlowerField;
  private island: IslandView | null = null;
  private old: IslandView | null = null;
  private ready: { theme: number; view: IslandView; jobs: (() => void)[] } | null = null;
  private after = -1;
  /** Gone from the stage, thrown away after the next picture: until then their shaders can be used again. */
  private trash: (() => void)[] = [];
  private islet: THREE.Mesh | null = null;
  private flyers: Flyer[] = [];
  private minis: Flyer[] = [];
  private timers: { t: number; fn: () => void }[] = [];
  private fly: { v: number; from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; gold: boolean; onLand: () => void } | null = null;
  private kingFly: { v: number; from: THREE.Vector3; to: THREE.Vector3; t: number; onLand: () => void } | null = null;
  private rand = rng(1);
  private readonly M = new THREE.Matrix4();
  private readonly A = new THREE.Matrix4();
  private readonly P = new THREE.Vector3();
  private readonly Q = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, repaints: Repaints, film: FilmSource = 1) {
    this.repaints = repaints;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.portraits = new Portraits(this.renderer, repaints, 176, film);
    addLights(this.scene);
    this.field = new CreatureField(this.scene, 90);
    this.crowd = new CrowdField(this.scene, 220);
    this.shadows = new Shadows(this.scene, repaints, 300);
    this.clouds = new Clouds(this.scene, repaints);
    this.crowns = new Crowns(this.scene);
    this.pieces = new Pieces(this.scene);
    this.wardrobe = new Wardrobe(this.scene);
    this.bloom = new FlowerField(this.scene);
    this.parts = new Billboards(this.scene, repaints, () => this.rand());
    this.rings = new Rings(this.scene);
  }

  private r(a: number, b: number): number {
    return a + this.rand() * (b - a);
  }

  // ---------------------------------------------------------------- size and themes

  resize(rect: GameRect): void {
    const moved = this.layout.resize(rect);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(rect.pixelWidth, rect.pixelHeight, false);
    this.renderer.setViewport(0, 0, rect.pixelWidth, rect.pixelHeight);
    this.sky.u.aspect.value = this.layout.H / this.layout.W;
    for (const [i, e] of this.board.entries()) {
      if (e) {
        e.x = this.layout.cells[i]!.x;
        e.z = this.layout.cells[i]!.z;
      }
    }
    if (moved && this.theme >= 0) {
      this.dropReady();
      const { theme, after } = this;
      this.theme = -1; // the size of the island has changed
      this.setTheme(theme, true, after);
    }
    else this.placeIslet();
  }

  private build(theme: number): IslandView {
    const L = this.layout;
    const v = new IslandView(this.repaints, THEMES[theme]!, L.hx, L.hz, L.cells);
    this.scene.add(v.group);
    v.group.visible = false;
    return v;
  }
  /** Build the next island in advance, a part with every picture, so that no frame is long. */
  prepare(theme: number): void {
    if (this.ready?.theme === theme) return;
    this.dropReady();
    const view = this.build(theme), jobs: (() => void)[] = [];
    for (let i = 0; i < 3; i++) jobs.push(() => void view.step());
    for (let i = 0; i < 2; i++) jobs.push(() => {
      const map = view.group.children.flatMap((o) => ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).map ?? [])[i];
      if (map) this.renderer.initTexture(map);
    });
    this.ready = { theme, view, jobs };
  }
  private dropReady(): void {
    if (!this.ready) return;
    this.scene.remove(this.ready.view.group);
    this.ready.view.dispose();
    this.ready = null;
  }
  private dropOld(): void {
    if (!this.old) return;
    const { old } = this;
    this.scene.remove(old.group);
    this.trash.push(() => old.dispose());
    this.old = null;
  }
  /** `now`: be there; otherwise the old island drifts away and the new one floats in. */
  setTheme(theme: number, now: boolean, after = Math.min(theme + 1, KING_THEME)): void {
    const T = THEMES[theme]!;
    this.dropOld();
    if (now && this.island && this.theme === theme) {
      // the same picture again: the island stays
      this.island.thump(0, 0, 0);
      this.island.group.position.set(0, 0, 0);
    } else {
      if (now && this.ready?.theme !== theme) this.dropReady();
      const next = (this.ready?.theme === theme ? this.ready.view : this.build(theme)).complete();
      if (this.ready?.theme === theme) this.ready = null;
      this.old = this.island;
      this.island = next;
      next.group.visible = true;
      this.theme = theme;
      if (now) this.dropOld();
    }
    this.travel = now ? 1 : 0;
    this.sky.setTheme(T, now);
    this.clouds.setTheme(T);
    if (this.after !== after || !this.islet) {
      const { islet } = this;
      if (islet) {
        this.scene.remove(islet);
        this.trash.push(() => disposeAll(islet));
      }
      this.after = after;
      this.islet = createIslet(THEMES[after]!, 0.62);
      this.scene.add(this.islet);
    }
    this.placeIslet();
  }
  get themeId(): string {
    return THEMES[this.theme]?.id ?? '';
  }
  get themeName(): string {
    return THEMES[this.theme]?.name ?? '';
  }
  /** Only the light changes: the golden sky of the King. */
  setLight(theme: number): void {
    this.sky.setTheme(THEMES[theme]!);
    this.clouds.setTheme(THEMES[theme]!);
  }
  private isletY = 0;
  private placeIslet(): void {
    this.isletY = this.layout.tall ? -0.4 : -0.9;
    this.islet?.position.set(-2.3, this.isletY - Math.cos(this.T * 1.3) * 0.09, -3 * this.layout.dz - 3.4);
  }

  // ---------------------------------------------------------------- time

  later(d: number, fn: () => void): void {
    this.timers.push({ t: this.T + d, fn });
  }
  /** Forget everything that was planned. */
  stopTimers(): void {
    this.timers = [];
    this.fly = null;
    this.kingFly = null;
  }
  /** An empty stage in a known state (a new run, or the same seed again). */
  reset(seed: number): void {
    this.rand = rng(seed * 31 + 7);
    this.T = 0;
    this.stopTimers();
    this.flyers = [];
    this.minis = [];
    this.parts.clear();
    this.rings.clear();
    this.board.fill(null);
    this.flowers = [];
    this.king = null;
    this.kingHand = -1;
    this.aim = null;
    this.hint = null;
    this.lit = [];
    this.strong = [];
    this.faint = [];
    this.family = null;
    this.setTwist(null, []);
    this.gold = [false, false, false];
    this.rays = this.raysNow = this.shake = this.zoom = this.lift = this.liftNow = 0;
  }

  /** The sky as on the first day (only where the whole picture changes anyway). */
  calmSky(): void {
    this.clouds.reset();
    this.mix = 1;
    this.layout.setCamera(1, 0, 0, 0, 0);
  }

  // ---------------------------------------------------------------- creatures

  private ent(v: number, x: number, z: number, o: Partial<Ent> = {}): Ent {
    return { v, x, y: 0, z, size: 1, sx: 1, sy: 1, angle: 0, spin: null, mood: CALM, moodT: 0, flash: 0, phase: this.r(0, 6.28), blink: this.r(0.5, 5), land: 9, act: null, ...o };
  }
  /** Put a creature on a cell; it falls from the sky unless `delay` is negative. */
  put(cell: number, v: number, delay: number, height = 6): void {
    const c = this.layout.cells[cell]!;
    const e = (this.board[cell] = this.ent(v, c.x, c.z));
    if (delay >= 0) {
      e.act = { type: 'drop', t: -delay, dur: 0.4, height };
      e.y = height;
    }
  }
  /** What stands on this island besides creatures and flowers. */
  setTwist(t: Twist | null, rocks: number[]): void {
    this.twist = t;
    this.rocks = rocks;
    this.touched.clear();
    this.whirl = 0;
    if (t?.id === 'cloud') this.cloudZ = this.rowZ(t.row);
  }
  private rowZ(row: number): number {
    return this.layout.cells[ROW_CELLS[row]![0]!]!.z;
  }
  /** A mushroom was touched: boyon. */
  bounce(cell: number): void {
    const c = this.layout.cells[cell]!;
    this.touched.set(cell, this.T);
    this.rings.wave(c.x, c.z, 1.7, '#ffb3a8', 0.5);
    this.parts.burst('puff', c.x, 0.2, c.z, { n: 8, speed: 3, up: 0.8, size: 0.36, life: 0.4, gravity: 0, colors: ['#fff2dc', '#ffffff'] });
  }
  /** Pinwheel and cloud: creatures move to other cells, one after the other. */
  slide(moves: readonly { from: number; to: number }[], quick = false): void {
    const who = moves.map((m) => this.board[m.from] ?? null), { cells } = this.layout;
    for (const m of moves) this.board[m.from] = null;
    if (this.twist?.id === 'wheel') this.whirl = 1;
    moves.forEach((m, i) => {
      const e = who[i], to = cells[m.to]!;
      if (!e) return;
      this.stand(e);
      // still turning: it is already who it is going to be
      if (e.act?.type === 'roll') {
        e.v = e.act.to;
        e.angle = e.y = 0;
        e.act = null;
      }
      this.board[m.to] = e;
      // the last one of a row leaps back over all the others
      const far = Math.hypot(to.x - e.x, to.z - e.z) > 1.8;
      if (quick) Object.assign(e, { x: to.x, z: to.z });
      else e.act = { type: 'slide', t: -(i % 6) * 0.03, dur: 0.34, x0: e.x, z0: e.z, x1: to.x, z1: to.z, height: far ? 1.7 : 0.35 };
    });
  }
  /** End a slide at once: it stands where it was going to. */
  private stand(e: Ent): void {
    if (e.act?.type !== 'slide') return;
    e.x = e.act.x1;
    e.z = e.act.z1;
    e.act = null;
  }
  standAll(): void {
    for (const e of this.board) if (e) this.stand(e);
  }
  roll(cell: number, to: number, fromX: number, fromZ: number, delay: number): void {
    const e = this.board[cell];
    if (!e) return;
    this.stand(e);
    const dx = e.x - fromX || 0.01, dz = e.z - fromZ;
    e.act = { type: 'roll', t: -delay, dur: 0.32, to, axis: new THREE.Vector3(dz, 0, -dx).normalize(), swapped: false };
  }
  /** Just before it pops; `v` = who it is by now (it may still have been rolling). */
  swell(cell: number, v: number): void {
    const e = this.board[cell];
    if (!e) return;
    this.stand(e);
    e.v = v;
    e.act = { type: 'swell', t: -this.r(0, 0.04), dur: 0.17 };
  }
  /** Swell and lean over to a place: a hug. */
  lean(cell: number, x: number, z: number): void {
    const e = this.board[cell];
    if (e?.act?.type === 'swell') e.act.to = { x: e.x + (x - e.x) * 0.34, z: e.z + (z - e.z) * 0.34 };
  }
  feel(mood: number, seconds: number, chance = 1): void {
    for (const e of this.board) {
      if (e && this.rand() < chance) {
        e.mood = mood;
        e.moodT = seconds;
      }
    }
  }
  /** Popped creatures leap off the island, laughing, some of them at the camera. */
  launch(cell: number, power = 1): void {
    const e = this.board[cell];
    if (!e) return;
    this.stand(e);
    this.board[cell] = null;
    const toCam = !this.calm && this.rand() < 0.2 * power;
    this.flyers.push({
      v: e.v, x: e.x, y: 0.3, z: e.z,
      vx: clamp((e.x + this.r(-1.2, 1.2)) * 1.15 + this.r(-1, 1), -4, 4) * (toCam ? 0.35 : 1),
      vy: this.r(6.5, 9.5) + (toCam ? 2 : 0), vz: toCam ? this.r(3, 5) : this.r(-1.8, 1.4),
      va: this.r(3, 7) * (this.rand() < 0.5 ? -1 : 1), ang: 0, age: 0, life: 1.25, size: 1.15, flash: 0.5, stay: false,
      axis: new THREE.Vector3(this.r(-0.3, 0.3), this.r(-1, 1), this.r(-1, 1)).normalize(), gold: !!e.gold,
    });
  }
  /** Little ones that spray out of a big moment; `stay` = they dance on the island afterwards. */
  mini(v: number, x: number, z: number, n: number, speed = 1, stay = false): void {
    const count = this.calm ? Math.ceil(n / 2) : n;
    for (let i = 0; i < count; i++) {
      if (this.minis.length >= 210) this.minis.shift();
      const a = this.r(0, 6.28), s = this.r(0.6, 3.2) * speed;
      this.minis.push({
        v: v < 0 ? Math.floor(this.rand() * F) : v, x, y: 0.5, z, vx: Math.cos(a) * s, vy: this.r(4, 9), vz: Math.sin(a) * s * 0.7,
        va: this.r(-9, 9), ang: 0, age: 0, life: stay ? 600 : this.r(1, 1.9), size: stay ? this.r(0.46, 0.72) : this.r(0.3, 0.46), flash: 0, stay,
        axis: new THREE.Vector3(this.r(-1, 1), this.r(-1, 1), this.r(-1, 1)).normalize(),
      });
    }
  }
  /** A bunny in a chain jumps far higher than anybody else (the cell is already empty). */
  leap(cell: number): void {
    const c = this.layout.cells[cell]!;
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const e = this.flyers[i]!;
      if (e.age > 0 || Math.abs(e.x - c.x) > 0.4 || Math.abs(e.z - c.z) > 0.4) continue;
      e.vy = this.r(11, 13);
      e.vx *= 0.5;
      e.life = 1.6;
      e.size = 1.3;
      return;
    }
  }
  /** Fly in an arc and be there after `T` seconds. */
  private hop(v: number, from: THREE.Vector3, to: THREE.Vector3, T: number, size: number): void {
    this.flyers.push({
      v, x: from.x, y: from.y, z: from.z, vx: (to.x - from.x) / T, vy: (to.y - from.y) / T + 7.5 * T, vz: (to.z - from.z) / T,
      va: (Math.PI * 2) / T, ang: 0, age: 0, life: T, size, flash: 0.3, stay: false, axis: X_AXIS,
    });
  }
  /** A creature hops into the crown at the end of the shelf. */
  toCrown(v: number, x: number, z: number, delay: number): void {
    const to = this.layout.worldAt(this.crownAt.x, this.crownAt.y, 2.5);
    if (to) this.later(delay, () => this.hop(v, new THREE.Vector3(x, 0.6, z), to, 0.75, 1));
    // a puff of gold where the crown is
    if (to) this.later(delay + 0.72, () => this.parts.burst('star', to.x, to.y, to.z, { n: 4, speed: 1.6, up: 2, size: 0.4, life: 0.5, gravity: 2, colors: ['#fff36b', '#ffffff'] }));
  }
  /** Where the crown of the shelf is on the screen (the HUD tells). */
  crownAt = { x: 220, y: 30 };
  /** A creature brings something to a place in the hand. */
  toHand(v: number, x: number, z: number, slot: number, onArrive: () => void): void {
    const h = this.layout.hand(slot), to = this.layout.worldAt(h.x, h.y, 2);
    if (to) this.hop(v, new THREE.Vector3(x, 0.6, z), to, 0.8, 1.7);
    this.later(0.8, onArrive);
  }
  /** A die from the hand goes up as a firework. */
  firework(slot: number, v: number, x: number, z: number): void {
    const h = this.layout.hand(slot), from = this.layout.worldAt(h.x, h.y, 2) ?? new THREE.Vector3(0, 2, 4);
    const T = 0.34, top = new THREE.Vector3(x, 3.2, z);
    this.flyers.push({
      v, x: from.x, y: from.y, z: from.z, vx: (top.x - from.x) / T, vy: (top.y - from.y) / T + 7.5 * T, vz: (top.z - from.z) / T,
      va: 16, ang: 0, age: 0, life: T, size: 1.3, flash: 0.3, stay: false, axis: X_AXIS,
    });
    this.later(T, () => {
      const col = [SPECIES[v]!.body, SPECIES[v]!.rim, '#ffffff', '#fff36b'];
      this.parts.burst('star', x, 3.2, z, { n: 26, speed: 5.5, up: 4, size: 0.46, life: 0.9, gravity: 4, colors: col });
      this.parts.burst('spark', x, 3.2, z, { n: 14, speed: 4, up: 3, size: 0.7, life: 0.7, gravity: 3, colors: ['#ffffff', '#fff36b'] });
      this.mini(v, x, z, 5);
      this.kick(0.35, 0.02);
    });
  }

  throwDie(slot: number, v: number, cell: number, dur: number, gold: boolean, onLand: () => void): void {
    const h = this.layout.hand(slot), c = this.layout.cells[cell]!;
    this.fly = { v, from: this.layout.worldAt(h.x, h.y, 2) ?? new THREE.Vector3(0, 2, 4), to: new THREE.Vector3(c.x, 0, c.z), t: 0, dur, gold, onLand };
  }
  get flying(): boolean {
    return !!this.fly || !!this.kingFly;
  }
  throwKing(v: number, cell: number, onLand: () => void): void {
    const h = this.layout.hand(1), c = this.layout.cells[cell]!;
    this.kingFly = { v, from: this.layout.worldAt(h.x, h.y, 2) ?? new THREE.Vector3(0, 2, 4), to: new THREE.Vector3(clamp(c.x, -1.3, 1.3), 0, c.z), t: 0, onLand };
  }
  standKing(v: number, cell: number): void {
    const c = this.layout.cells[cell]!;
    this.king = this.ent(v, clamp(c.x, -1.3, 1.3), c.z, { size: this.kingSize, land: 0, mood: JOY, moodT: 999, flash: 0.8 });
  }

  // ---------------------------------------------------------------- effects

  thump(x: number, z: number, power: number): void {
    this.island?.thump(x, z, this.calm ? power * 0.4 : power);
  }
  kick(shake: number, zoom = 0): void {
    if (this.calm) return;
    this.shake = Math.max(this.shake, shake);
    this.zoom = Math.max(this.zoom, zoom);
  }
  /** Petals fly from a place on the lawn to a flower. */
  petalsTo(n: number, count: number, x: number, z: number): void {
    const f = this.flowers[n];
    if (!f) return;
    const c = this.layout.cells[f.cell]!;
    this.parts.fly('petal', this.P.set(x, 0.7, z), this.Q.set(c.x, FACE_Y, c.z), { n: count, life: 0.42, size: 0.4 });
  }
  /** Petals fly from a flower up to the score. */
  petalsUp(n: number, count: number): void {
    const f = this.flowers[n];
    if (!f) return;
    const c = this.layout.cells[f.cell]!, L = this.layout;
    const up = L.worldAt(L.W / 2, L.safeTop + 84, 2.5);
    if (up) this.parts.fly('petal', this.P.set(c.x, FACE_Y + 0.2, c.z), up, { n: count, life: 0.4, size: 0.5, color: n % 2 ? '#ff86c0' : '#ff5fa8' });
  }
  /** Where the face of the King is on the page, from his ears to his chin; null = he is not there. */
  kingFace(): { top: number; bottom: number } | null {
    const k = this.king, L = this.layout, s = this.kingSize;
    return k && { top: L.screenOf(k.x, DIE.h * s, k.z).y, bottom: L.screenOf(k.x, 0.12 * s, k.z + (DIE.d / 2) * s).y };
  }
  flowerAt(n: number): { x: number; y: number } {
    const c = this.layout.cells[this.flowers[n]!.cell]!;
    return this.layout.screenOf(c.x, 0.05, c.z + 0.3);
  }

  // ---------------------------------------------------------------- motion

  advance(dt: number): void {
    this.T += dt;
    this.ringDt += dt;
    // timers run in order, also those that a timer adds
    for (;;) {
      let best = -1;
      for (let i = 0; i < this.timers.length; i++) if (this.timers[i]!.t <= this.T && (best < 0 || this.timers[i]!.t < this.timers[best]!.t)) best = i;
      if (best < 0) break;
      this.timers.splice(best, 1)[0]!.fn();
    }
    for (const e of this.board) if (e) this.moveEnt(e, dt);
    const k = this.king;
    if (k) {
      k.land += dt;
      k.flash = Math.max(0, k.flash - dt * 2.4);
      if (this.kingHome) { // he hops to the middle, where the result card leaves room for him
        k.x += (0 - k.x) * Math.min(1, dt * 4);
        k.z += (0.4 - k.z) * Math.min(1, dt * 4);
      }
    }
    for (const f of this.flowers) {
      f.shown = f.shown < f.petals ? Math.min(f.petals, f.shown + dt * Math.max(7, (f.petals - f.shown) * 9)) : f.petals;
      f.joy = Math.max(0, f.joy - dt * 1.6);
    }
    for (let s = 0; s < 3; s++) this.handAge[s]! += dt;
    this.moveThrown(dt);
    this.flyers = this.flyers.filter((e) => (e.age += dt) < e.life);
    for (const e of this.flyers) {
      e.vy -= 15 * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      e.ang += e.va * dt;
      e.flash = Math.max(0, e.flash - dt * 3);
    }
    this.moveMinis(dt);
    this.whirl = Math.max(0, this.whirl - dt * 1.3);
    this.turn += dt * Math.PI * 2 * (0.3 + 2.7 * Math.min(1, this.whirl * 1.6)) * (this.calm ? 0.3 : 1);
    if (this.twist?.id === 'cloud') this.cloudZ += (this.rowZ(this.twist.row) - this.cloudZ) * Math.min(1, dt * 5);
    if (this.title && this.rand() < dt * 14) this.parts.burst('spark', this.r(-3, 3), this.r(0.4, 3.2), this.r(-1.5, 1.5), { n: 1, speed: 0.2, up: 0.3, size: this.r(0.2, 0.55), life: 0.9, gravity: 0, colors: ['#ffffff', '#fff36b'] });
    if (this.rays > 0.6 && this.rand() < dt * 20) this.parts.burst('glow', this.r(-3.2, 3.2), 0.2, this.r(-3.6, 3.6), { n: 1, speed: 0.2, up: 2.4, size: 0.22, life: 1.2, gravity: -1, colors: ['#fff6b0', '#ffffff'] });

    this.mix = clamp(this.mix + ((this.title ? -1 : 1) * dt) / 0.55, 0, 1);
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.zoom = Math.max(0, this.zoom - dt * 0.12);
    this.liftNow += (this.lift - this.liftNow) * Math.min(1, dt * 7);
    this.raysNow += (this.rays - this.raysNow) * Math.min(1, dt * 6);
    this.sky.update(dt);
    this.sky.u.rays.value = this.raysNow;
    this.sky.u.t.value = this.T;
    if (this.travel < 1 && this.island) {
      this.travel = Math.min(1, this.travel + dt / 0.75);
      const p = ease(this.travel);
      this.island.group.position.set((1 - p) * 13, (1 - p) * 1.6 + Math.sin(p * Math.PI) * 0.4, (1 - p) * -5);
      if (this.old) {
        this.old.group.position.set(-13 * p, -2.5 * p, 2 * p);
        this.old.update(dt);
        if (this.travel >= 1) this.dropOld();
      }
    }
    this.clouds.wind = this.travel < 1 ? -9 * Math.sin(this.travel * Math.PI) : 0;
    this.island?.update(dt);
    if (this.islet) this.islet.position.y = this.isletY - Math.cos(this.T * 1.3) * 0.09;
    this.clouds.update(dt, this.layout.camera.quaternion);
    this.parts.update(dt);
  }

  private moveEnt(e: Ent, dt: number): void {
    e.land += dt;
    e.blink -= dt;
    if (e.moodT > 0 && (e.moodT -= dt) <= 0) e.mood = CALM;
    if (e.blink < -0.11) e.blink = this.r(1.5, 6);
    let sq = Math.sin(this.T * 3.1 + e.phase) * 0.022;
    if (e.land < 0.5) sq -= Math.exp(-e.land * 9) * Math.cos(e.land * 26) * 0.34;
    e.angle = 0;
    e.spin = null;
    e.y = 0;
    e.size = 1;
    const a = e.act;
    if (a) {
      a.t += dt;
      const p = a.t / a.dur;
      if (a.type === 'roll' && p >= 0) {
        const q = Math.min(1, p), s = q * q * (3 - 2 * q);
        if (s >= 0.5 && !a.swapped) {
          e.v = a.to;
          a.swapped = true;
          e.flash = 0.45;
          this.parts.burst('spark', e.x, 0.9, e.z, { n: 2, speed: 1, up: 1.4, size: 0.3, life: 0.35, gravity: 2, colors: ['#ffffff', '#fff3a8'] });
        }
        e.spin = a.axis;
        e.angle = ((s >= 0.5 ? s - 1 : s) * Math.PI) / 2;
        e.y = Math.sin(q * Math.PI) * 0.55;
        if (p >= 1) {
          e.v = a.to;
          e.act = null;
          e.land = 0.04;
        }
      } else if (a.type === 'drop') {
        const q = clamp(p, 0, 1);
        e.y = a.height * (1 - q * q);
        sq += 0.18 * q;
        if (p >= 1) {
          e.act = null;
          e.land = 0;
          e.y = 0;
          this.parts.burst('puff', e.x, 0.1, e.z + 0.2, { n: 2, speed: 1.4, up: 0.6, size: 0.3, life: 0.35, gravity: 0, colors: ['#ffffff'] });
        }
      } else if (a.type === 'slide') {
        const q = clamp(p, 0, 1), s = q * q * (3 - 2 * q);
        e.x = lerp(a.x0, a.x1, s);
        e.z = lerp(a.z0, a.z1, s);
        e.y = Math.sin(q * Math.PI) * a.height;
        if (p >= 1) {
          this.stand(e);
          e.land = 0.02;
        }
      } else if (a.type === 'swell') {
        const q = clamp(p, 0, 1);
        e.mood = JOY;
        e.moodT = 0.5;
        e.size = 1 + 0.3 * Math.sin(q * 1.9);
        if (a.to) {
          e.x += (a.to.x - e.x) * Math.min(1, dt * 14);
          e.z += (a.to.z - e.z) * Math.min(1, dt * 14);
        }
        e.y = q * q * 0.3;
        e.flash = Math.max(e.flash, q * 0.35);
        sq += Math.sin(q * 9) * 0.1;
      }
    }
    e.sy = 1 + sq;
    e.sx = 1 - sq * 0.6;
    e.flash = Math.max(0, e.flash - dt * 2.6);
  }

  private moveThrown(dt: number): void {
    const f = this.fly;
    if (f) {
      f.t += dt;
      const p = clamp(f.t / f.dur, 0, 1);
      if (this.blaze) this.parts.burst('spark', lerp(f.from.x, f.to.x, p), this.arcY(f, p) + 0.4, lerp(f.from.z, f.to.z, p), { n: 2, speed: 1, up: 0.8, size: 0.7, life: 0.4, gravity: 0, colors: ['#ff8d2e', '#ffd23a', '#ff5a5a'] });
      else if (this.rand() < dt * 50) this.parts.burst('spark', lerp(f.from.x, f.to.x, p), this.arcY(f, p) + 0.3, lerp(f.from.z, f.to.z, p), { n: 1, speed: 0.3, up: 0.2, size: 0.32, life: 0.3, gravity: 0, colors: ['#ffffff', SPECIES[f.v]!.rim] });
      if (p >= 1) {
        this.fly = null;
        f.onLand();
      }
    }
    const g = this.kingFly;
    if (g) {
      g.t += dt;
      const at = this.kingAt(g);
      if (this.rand() < dt * 54) this.parts.burst('star', at.x + this.r(-0.8, 0.8), at.y + this.r(0, 1), at.z, { n: 1, speed: 1, up: 1, size: 0.4, life: 0.5, gravity: 1, colors: ['#fff36b', '#ffffff'] });
      if (g.t >= 1) {
        this.kingFly = null;
        g.onLand();
      }
    }
  }
  private arcY(f: { from: THREE.Vector3 }, p: number): number {
    return lerp(f.from.y, 0, p * p) + Math.sin(p * Math.PI) * 1.5;
  }
  /** The King's leap: up to the camera, hang, slam. */
  private kingAt(f: { from: THREE.Vector3; to: THREE.Vector3; t: number }): { x: number; y: number; z: number; size: number; ang: number } {
    const ax = 0, ay = 3.1, az = 2.3, big = this.kingSize * (this.calm ? 1.1 : 1.45);
    if (f.t < 0.5) {
      const p = ease(f.t / 0.5);
      return { x: lerp(f.from.x, ax, p), y: lerp(f.from.y, ay, p), z: lerp(f.from.z, az, p), size: lerp(1.4, big, p), ang: p * Math.PI * 2 };
    }
    if (f.t < 0.82) return { x: ax, y: ay + (f.t - 0.5) * 0.6, z: az, size: big, ang: 0 };
    const p = clamp((f.t - 0.82) / 0.18, 0, 1);
    return { x: lerp(ax, f.to.x, p), y: lerp(ay + 0.2, 0, p * p), z: lerp(az, f.to.z, p), size: lerp(big, this.kingSize, p), ang: 0 };
  }

  private moveMinis(dt: number): void {
    const zMax = 3 * this.layout.dz;
    this.minis = this.minis.filter((e) => (e.age += dt) < e.life);
    for (const e of this.minis) {
      e.vy -= 12 * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.z += e.vz * dt;
      e.ang += e.va * dt;
      if (e.stay) { // the crowd stays on the island and keeps jumping for joy
        e.x = clamp(e.x, -2.8, 2.8);
        e.z = clamp(e.z, -zMax - 0.3, zMax + 0.4);
        if (e.y < 0 && e.vy < 0) {
          e.y = 0;
          e.vy = this.r(2, 4.6);
          e.vx *= 0.35;
          e.vz *= 0.35;
          e.va = 0;
          e.axis.set(0, 1, 0);
          e.ang = this.r(-0.5, 0.5);
        }
      } else if (e.y < 0 && e.vy < 0 && Math.abs(e.x) < 3.1 && Math.abs(e.z) < zMax + 0.6 && e.age < e.life - 0.4) {
        e.y = 0;
        e.vy *= -0.55;
        e.va *= 0.6;
      }
    }
  }

  // ---------------------------------------------------------------- drawing

  draw(): void {
    const { layout: L, T, field, shadows, rings, parts, crowns, M } = this;
    const s = this.shake;
    L.setCamera(this.mix, this.zoom, this.liftNow, Math.sin(T * 57) * s * 0.09, Math.sin(T * 71) * s * 7);
    field.begin();
    this.crowd.begin();
    shadows.begin();
    crowns.begin();
    this.pieces.begin();
    this.wardrobe.begin();
    this.bloom.begin();
    rings.begin();
    parts.begin(L.camera);

    if (this.mix < 0.3) this.drawTitle();
    if (!this.title || this.mix >= 0.3) this.drawBoard();
    const pv = this.aim;
    if (pv) this.drawAim(pv);
    if (this.king) this.drawKing(this.king);
    if (pv) this.drawPath(this.selected, pv.cell, 1);
    else if (this.hint && this.handOn) this.drawPath(this.hint.slot, this.hint.cell, 0.9);
    const f = this.fly;
    if (f) {
      const p = clamp(f.t / f.dur, 0, 1), x = lerp(f.from.x, f.to.x, p), z = lerp(f.from.z, f.to.z, p);
      poseMatrix(M, x, this.arcY(f, p) + (1 - p) * 0.3, z, { size: lerp(1.35, 1, p), spin: X_AXIS, angle: -ease(p) * Math.PI * 4, sy: 1 + Math.sin(p * Math.PI) * 0.1 });
      field.add(f.v, JOY + (f.gold ? GOLD : 0), M);
      shadows.add(x, z, 0.5 + p * 0.5);
    }
    if (this.kingFly) {
      const k = this.kingAt(this.kingFly);
      poseMatrix(M, k.x, k.y, k.z, { size: k.size, spin: X_AXIS, angle: -k.ang });
      field.add(this.kingFly.v, k.ang ? WOW : JOY, M);
      shadows.add(k.x, k.z, k.size * clamp(1 - k.y / 7, 0.25, 1));
      crowns.add(k.x, k.y + (DIE.h + 0.04) * k.size, k.z - 0.25, k.size * 0.8, -0.1, T * 3);
    }
    for (const e of this.flyers) {
      poseMatrix(M, e.x, e.y, e.z, { size: e.size * clamp((e.life - e.age) / Math.min(0.3, e.life * 0.3), 0, 1), spin: e.axis, angle: e.ang });
      field.add(e.v, JOY + (e.gold ? GOLD : 0), M, e.flash);
    }
    for (const e of this.minis) {
      poseMatrix(M, e.x, e.y, e.z, { size: e.size * clamp((e.life - e.age) / 0.25, 0, 1), spin: e.axis, angle: e.ang });
      this.crowd.add(e.v, M);
    }
    this.drawHand();

    field.end();
    this.crowd.end();
    shadows.end();
    crowns.end();
    this.pieces.end();
    this.wardrobe.end();
    this.bloom.end();
    rings.end(this.ringDt);
    this.ringDt = 0;
    parts.end();
    const r = this.renderer;
    r.info.reset();
    r.clear();
    r.render(this.sky.scene, this.sky.camera);
    r.render(this.scene, L.camera);
    for (const drop of this.trash.splice(0)) drop();
    this.ready?.jobs.shift()?.();
  }

  private drawTitle(): void {
    const { M, T } = this, gone = this.title ? 1 : 1 - this.mix / 0.3;
    const spots = [[-2.25, 0.45], [-1.5, 1.6], [-0.52, 2.2], [0.52, 2.2], [1.5, 1.6], [2.25, 0.45]] as const;
    for (let v = 0; v < 6; v++) {
      const [x, z] = spots[v]!;
      const hop = Math.max(0, Math.sin(T * 4.2 - v * 0.8)) ** 2 * (this.calm ? 0.1 : 0.34), sq = hop < 0.02 ? -0.07 : 0.05;
      poseMatrix(M, x, hop, z, { size: 1.05 * gone, sy: 1 + sq, sx: 1 - sq * 0.6, yaw: -x * 0.09 });
      this.field.add(v, hop > 0.2 ? JOY : CALM, M);
      this.wardrobe.wear(v, M);
      this.shadows.add(x, z, gone * (1.05 - hop * 0.5));
    }
    const hop = Math.max(0, Math.sin(T * 4.2)) ** 2 * 0.12, sq = Math.sin(T * 4.2) * 0.03, size = 2.5 * gone;
    poseMatrix(M, 0, hop, -0.45, { size, sy: 1 + sq, sx: 1 - sq * 0.6 });
    this.field.add(0, JOY, M);
    this.wardrobe.wear(0, M, { crowned: true });
    this.shadows.add(0, -0.45, size);
    this.crowns.add(0, hop + (DIE.h + 0.02) * size * (1 + sq), -0.73, size * 0.82, -0.12, 0, Math.sin(T * 2) * 0.06);
    for (const [i, x] of [-2.75, 2.75].entries()) this.bloom.add({ x, z: -1.1, petals: 8, open: true, joy: 0, ghost: 0, size: 1.5 * gone }, T + i);
  }

  private drawBoard(): void {
    const { M, T, field, shadows, rings, aim } = this, cells = this.layout.cells;
    const known = !!aim?.known;
    const next = new Map(known ? aim!.next.map((b) => [b.i, b.to]) : []);
    // where the chosen die pops something everybody keeps the full light; a ring says: long chain
    const guide = !known && this.handOn && this.lit.length > 0, lit = new Set(guide ? this.lit : []), beat = 0.5 + Math.sin(T * 5) * 0.5;
    if (guide) {
      for (const i of this.strong) {
        if (this.board[i]?.act?.type === 'drop') continue;
        rings.mark(cells[i]!.x, cells[i]!.z + 0.06, 0.64 + beat * 0.04, '#ffffff', 1, 0.025);
        rings.mark(cells[i]!.x, cells[i]!.z + 0.06, 0.55 + beat * 0.04, '#ffb800', 1, 0.03);
      }
      for (const i of this.faint) if (this.board[i]?.act?.type !== 'drop') rings.mark(cells[i]!.x, cells[i]!.z + 0.06, 0.6, '#ffffff', 0.35, 0.025);
    }
    if (this.family && T < this.family.until) {
      for (const i of this.family.cells) {
        const s = 0.66 + Math.abs(Math.sin(T * 9)) * 0.1;
        rings.mark(cells[i]!.x, cells[i]!.z + 0.04, s, '#ffffff', 1, 0.05);
        rings.mark(cells[i]!.x, cells[i]!.z + 0.04, s * 0.84, '#ff4d8d', 1, 0.055);
      }
    }
    this.drawPieces();
    for (let i = 0; i < N; i++) {
      const e = this.board[i];
      if (!e || (e.act?.type === 'drop' && e.act.t < 0)) continue;
      let { y, sx, sy, mood } = e, flash = e.flash, yaw = 0;
      if (mood === CALM && e.blink < 0) mood = JOY;
      if (known && aim) {
        const pops = aim.pops.has(i);
        if (i === aim.cell) {
          sy = 0.3;
          sx = 1.1;
        } else if (pops) {
          const h = Math.abs(Math.sin(T * 9 + CELLS[i]!.i));
          y += h * 0.2;
          mood = JOY;
          flash = 0.1 + h * 0.1;
          yaw = Math.sin(T * 14 + i) * 0.14;
          rings.mark(e.x, e.z, 0.56 + h * 0.05, aim.king ? '#ffd21f' : '#ffffff');
        } else if (next.has(i)) rings.mark(e.x, e.z, 0.5, '#ffffff', 0.55);
        else flash = -0.42;
      }
      else if (guide) {
        if (!lit.has(i)) flash = Math.max(flash - 0.24, -0.24);
      }
      poseMatrix(M, e.x, y, e.z, { sx, sy, size: e.size * 0.94, spin: e.spin, angle: e.angle, yaw });
      field.add(e.v, mood + (e.gold ? GOLD : 0), M, flash);
      shadows.add(e.x, e.z, e.size * (1 - clamp(y * 0.12, 0, 0.8)));
      if (e.v === this.star && !e.spin && i !== aim?.cell) this.parts.put('star', e.x + 0.37, y + 0.2, e.z + 0.5, 0.45, 0.45, Math.sin(T * 2.4 + i) * 0.25, '#ffd21f');
      const level = this.power[e.v]!;
      if (level && !e.spin && i !== aim?.cell) this.parts.put(level > 1 ? 'x2' : 'x1', e.x - 0.36, y + 0.92, e.z + 0.05, 0.36, 0.36, 0, '#ffffff');
    }
    for (const [n, f] of this.flowers.entries()) {
      const c = cells[f.cell]!, up = known && aim ? Math.max(0, (aim.petals[n] ?? f.petals) - f.petals) : 0;
      const pop = ease(Math.min(1, this.T * 1.6 - 0.2 * n));
      if (f.open) {
        this.parts.put('halo', c.x, FACE_Y, c.z - 0.25, 1.9, 1.9, T * 0.4, '#fff6c0', 0.55);
        rings.mark(c.x, c.z, 0.62 + Math.sin(T * 5) * 0.03, '#ffd21f', 0.9);
      }
      this.bloom.add({ x: c.x, z: c.z, petals: f.shown, open: f.open, joy: f.joy, ghost: up, size: 1.5 * Math.max(0.01, pop) }, T);
      shadows.add(c.x, c.z, 0.8);
    }
  }

  private drawPieces(): void {
    const { M, T, pieces, shadows, twist: t, aim } = this, { cells } = this.layout, grow = ease(Math.min(1, T * 2));
    for (const i of this.rocks) {
      poseMatrix(M, cells[i]!.x, 0, cells[i]!.z, { size: grow, yaw: i * 1.7 });
      pieces.add('rock', M);
      shadows.add(cells[i]!.x, cells[i]!.z, 0.95);
    }
    if (!t) return;
    for (const i of t.cells) {
      const c = cells[i]!;
      if (t.id === 'ice' || t.id === 'candy') {
        M.makeScale(grow, grow, grow).setPosition(c.x, 0.012, c.z);
        pieces.add(t.id, M);
      } else if (t.id === 'mush') {
        const age = T - (this.touched.get(i) ?? -9), press = aim?.known && aim.bounced.includes(i);
        const sq = press ? -0.3 + Math.sin(T * 11) * 0.08 : age < 0.9 ? -Math.exp(-age * 5) * Math.cos(age * 21) * 0.4 : Math.sin(T * 2.2 + i) * 0.015;
        poseMatrix(M, c.x, 0, c.z, { size: grow, sy: 1 + sq, sx: 1 - sq * 0.5 });
        pieces.add('mush', M);
        shadows.add(c.x, c.z, 1.05);
      } else {
        poseMatrix(M, c.x, 0, c.z, { size: grow });
        pieces.add('stick', M);
        M.makeRotationX(-0.35).multiply(this.A.makeRotationZ(-this.turn - i)).scale(this.Q.setScalar(1.08 * grow)).setPosition(c.x, 1.0 * grow, c.z + 0.14);
        pieces.add('wheel', M);
        shadows.add(c.x, c.z, 0.7);
      }
    }
    if (t.id !== 'cloud') return;
    // the wind blows along its row; the little one shows where it goes next
    const x = -this.layout.hx + 0.02, blow = Math.max(0, Math.sin(T * 2.6)) * 0.05, next = this.rowZ((t.row + 1) % 7);
    M.makeScale(1 + blow, 1 - blow, 1 + blow).setPosition(x, 0.62 + Math.sin(T * 1.7) * 0.06, this.cloudZ);
    pieces.add('cloud', M, 0.12);
    shadows.add(x, this.cloudZ, 0.8);
    M.makeScale(0.42, 0.42, 0.42).setPosition(x - 0.05, 0.3, next);
    pieces.add('cloud', M, -0.25);
    const row = ROW_CELLS[t.row]!, z = cells[row[0]!]!.z;
    for (let k = 0; k < 3; k++) {
      const q = (T * 0.45 + k / 3) % 1;
      this.parts.put('dot', lerp(x + 0.5, cells[row.at(-1)!]!.x + 0.4, q), 0.05, z + 0.56, 0.5, 0.055, 0, '#ffffff', 0.85 * Math.sin(q * Math.PI));
    }
  }

  private drawKing(k: Ent): void {
    const { M, T } = this, hop = this.calm ? 0 : Math.abs(Math.sin(T * 6.5)) * 0.35;
    let sq = Math.sin(T * 13) * 0.05;
    if (k.land < 0.5) sq -= Math.exp(-k.land * 8) * Math.cos(k.land * 24) * 0.35;
    poseMatrix(M, k.x, hop, k.z, { size: k.size, sy: 1 + sq, sx: 1 - sq * 0.55 });
    this.field.add(k.v, JOY, M, k.flash);
    this.wardrobe.wear(k.v, M, { crowned: true });
    this.shadows.add(k.x, k.z, k.size);
    this.crowns.add(k.x, hop + (DIE.h + 0.04) * k.size * (1 + sq), k.z - 0.25, k.size * 0.8, -0.1, T * 0.7, Math.sin(T * 6.5) * 0.08);
  }
  thumpKing(): void {
    const k = this.king;
    if (!k) return;
    k.land = 0;
    k.flash = 0.6;
    this.thump(k.x, k.z, 1.6);
    this.rings.wave(k.x, k.z, 5, '#fff36b', 0.6);
  }

  private drawAim(pv: Preview): void {
    const { M, T, layout: L } = this, c = L.cells[pv.cell]!;
    const size = pv.king ? 1.8 : 1.1, y = (pv.king ? 1.5 : 1.12) + Math.sin(T * 6) * 0.08;
    poseMatrix(M, c.x, y, c.z, { size, yaw: Math.sin(T * 3) * 0.12 });
    this.front(M, c.x, y, c.z, 0.55);
    // over candy the die is everybody at once
    const wild = !pv.king && this.twist?.id === 'candy' && this.twist.cells.includes(pv.cell), every = Math.floor(T * (this.calm ? 2 : 7)) % F;
    this.field.add(wild ? every : pv.v, JOY, M, 0.08);
    this.P.set(c.x, y + DIE.h * size * 0.5, c.z);
    this.towardCamera(this.P, 1.5);
    this.parts.put('halo', this.P.x, this.P.y, this.P.z, size * 2, size * 2, T * 0.8, wild ? SPECIES[(every + 3) % F]!.body : '#ffffff');
    this.shadows.add(c.x, c.z, size * 0.8, 0.05);
    this.rings.mark(c.x, c.z, 0.62 + Math.sin(T * 8) * 0.04, '#fff36b');
    if (pv.king) this.crowns.add(c.x, y + DIE.h * size, c.z - 0.2, size * 0.8);
    if (!pv.known || pv.king) return;
    for (const m of pv.moves) {
      // over the heads, along the way they will go
      const a = L.cells[m.from]!, b = L.cells[m.to]!, far = Math.hypot(b.x - a.x, b.z - a.z) > 1.8;
      const p = L.screenOf(a.x, 0.9, a.z), q = L.screenOf(b.x, 0.9, b.z), run = this.calm ? 0.5 : 0.42 + ((T * 1.4) % 1) * 0.16;
      this.P.set(far ? a.x : lerp(a.x, b.x, run), far ? 1.25 : 0.92, far ? a.z : lerp(a.z, b.z, run));
      this.towardCamera(this.P, 1.4);
      this.parts.put('arrow', this.P.x, this.P.y, this.P.z, 0.4, 0.4, Math.atan2(p.y - q.y, q.x - p.x), far ? '#ffd23a' : '#ffffff');
    }
    // who each neighbour will be: a little animal in a bubble beside its head, so both can be seen
    for (const b of pv.next) {
      const n = L.cells[b.i]!, hot = pv.pops.has(b.i);
      const s = hot ? 0.48 : 0.4, by = 1.2 + (hot ? Math.abs(Math.sin(T * 9 + CELLS[b.i]!.i)) * 0.16 : 0);
      this.P.set(n.x + (n.x - c.x) * 0.16 + 0.25, by, n.z + (n.z - c.z) * 0.1);
      this.towardCamera(this.P, 1.7);
      this.parts.put('bubble', this.P.x, this.P.y + 0.2, this.P.z, s * 1.6, s * 1.6, 0, hot ? '#fff36b' : '#ffffff');
      this.towardCamera(this.P, 1.2);
      poseMatrix(M, this.P.x, this.P.y - 0.02, this.P.z, { size: s });
      this.field.add(b.to, hot ? JOY : CALM, M);
    }
  }
  /** Dots from the hand to the cell; they run along, so the way of the throw can be read. */
  private drawPath(slot: number, cell: number, alpha: number): void {
    const L = this.layout, c = L.cells[cell]!, h = L.hand(slot), to = L.screenOf(c.x, 1.1, c.z);
    const y0 = h.y - 34, mx = (h.x + to.x) / 2, my = Math.min(y0, to.y) - 40, n = 11;
    for (let i = 0; i < n; i++) {
      const p = (i + ((this.T * 2.2) % 1)) / n, q = 1 - p;
      const x = q * q * h.x + 2 * q * p * mx + p * p * to.x, y = q * q * y0 + 2 * q * p * my + p * p * to.y;
      const px = L.nearAt(x, y, 9.5, this.P), s = (11 + 7 * p) * px;
      this.parts.put('dot', this.P.x, this.P.y, this.P.z, s, s, 0, '#ffffff', alpha * Math.min(1, 6 * q, 8 * p));
    }
  }
  private towardCamera(p: THREE.Vector3, by: number): void {
    this.Q.copy(this.layout.camera.position).sub(p).normalize();
    p.addScaledVector(this.Q, by);
  }
  /** Slide a matrix along the view ray, so it is drawn in front without looking bigger. */
  private front(m: THREE.Matrix4, x: number, y: number, z: number, by: number): void {
    this.P.set(x, y, z);
    this.towardCamera(this.P, by * 4);
    m.elements[12]! += this.P.x - x;
    m.elements[13]! += this.P.y - y;
    m.elements[14]! += this.P.z - z;
  }

  private drawHand(): void {
    if (!this.handOn) return;
    const { layout: L, M, A, T } = this, king = this.kingHand >= 0;
    const unit = Math.min(1.2, L.W / 380, (L.bottom - L.safeBottom) / 92);
    for (let s = 0; s < 3; s++) {
      const v = king ? this.kingHand : this.hand[s] ?? -1;
      if (king && s !== 1) continue;
      const h = L.hand(s), sel = king || s === this.selected, held = !!this.aim && sel;
      const gold = !king && this.gold[s]!;
      const age = this.handAge[s]!, grow = king ? 1 : age <= 0 ? 0 : age < 0.4 ? 1 - Math.exp(-age * 9) * Math.cos(age * 18) : 1;
      const wide = (king ? 150 : sel ? 104 : 82) * unit;
      let px = L.nearAt(h.x, h.y + (king ? 26 : 20) * unit, 9, this.P);
      this.parts.put(sel ? 'padGold' : 'pad', this.P.x, this.P.y, this.P.z, wide * px, wide * 0.72 * px, 0, '#ffffff');
      if (v < 0 || held || grow <= 0.02) continue;
      if (this.lastDie && !king) {
        // a sun behind each of the last dice, the chosen one larger
        px = L.nearAt(h.x, h.y, 8.8, this.P);
        const w = (sel ? 132 + Math.sin(T * 6) * 8 : 92) * unit * px;
        this.parts.put('halo', this.P.x, this.P.y, this.P.z, w, w, T * 0.7, '#ffb000');
        this.parts.put('halo', this.P.x, this.P.y, this.P.z + 0.001, w * 0.8, w * 0.8, -T, '#fff36b');
      }
      const size = (king ? 86 : sel ? 68 : 54) * unit * grow, bob = sel ? Math.abs(Math.sin(T * 5)) * 7 : Math.sin(T * 2.5 + s) * 2;
      px = L.nearAt(h.x, h.y - bob, 8, this.P);
      M.copy(L.camera.matrixWorld).setPosition(this.P);
      M.multiply(A.makeRotationX(0.62)).multiply(A.makeRotationY(sel ? Math.sin(T * 2.4) * 0.16 : (1 - s) * 0.18));
      M.multiply(A.makeScale(size * px, size * px, size * px)).multiply(A.makeTranslation(0, -0.33, 0));
      this.field.add(v, (sel ? JOY : CALM) + (gold ? GOLD : 0), M);
      this.wardrobe.wear(v, M, { crowned: king });
      if (gold) {
        for (let k = 0; k < 3; k++) {
          const a = T * 1.6 + k * 2.1, r = size * 0.62;
          px = L.nearAt(h.x + Math.cos(a) * r, h.y - bob + Math.sin(a) * r * 0.8, 7.3, this.P);
          const w = size * (0.26 + 0.12 * Math.sin(T * 7 + k * 2)) * px;
          this.parts.put('spark', this.P.x, this.P.y, this.P.z, w, w, 0, '#fff6b0');
        }
      }
      if (v === this.star && !king) {
        px = L.nearAt(h.x + size * 0.42, h.y - bob - size * 0.42, 7.2, this.P);
        this.parts.put('star', this.P.x, this.P.y, this.P.z, 24 * unit * px, 24 * unit * px, Math.sin(T * 2.4) * 0.2, '#ffd21f');
      }
      if (king) {
        px = L.nearAt(h.x, h.y - bob - size * 0.36, 7.4, this.P);
        const e = L.camera.rotation;
        this.crowns.add(this.P.x, this.P.y, this.P.z, size * 0.8 * px, e.x + 0.5, T, 0);
      }
    }
  }

  // ---------------------------------------------------------------- pictures off the screen

  /**
   * One picture made with the meshes of the stage, on a clear ground. The next `draw()` fills them
   * again, so nothing has to be put back but the camera's target.
   */
  private snap(W: number, H: number, cam: THREE.Camera, fill: () => void, extra?: THREE.Object3D): HTMLCanvasElement {
    const data = new ImageData(this.staged(fill, () => readPicture(this.renderer, this.scene, cam, W, H), extra), W, H);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    cv.getContext('2d')!.putImageData(data, 0, 0);
    return cv;
  }
  /** Fill the meshes, take the picture, and leave the stage as it was. */
  private staged<T>(fill: () => void, take: () => T, extra?: THREE.Object3D): T {
    const parts = [this.field, this.crowd, this.shadows, this.crowns, this.pieces, this.wardrobe, this.bloom] as const;
    for (const p of parts) p.begin();
    fill();
    for (const p of parts) p.end();
    // whatever was not filled now stays out of the picture
    const hidden = this.scene.children.filter((o) => o.visible && !(o instanceof THREE.Light) && !(o instanceof THREE.InstancedMesh && o.count > 0 && !this.scenery.has(o)));
    for (const o of hidden) o.visible = false;
    if (extra) this.scene.add(extra);
    const out = take();
    if (extra) this.scene.remove(extra);
    for (const o of hidden) o.visible = true;
    this.renderer.setViewport(0, 0, this.renderer.domElement.width, this.renderer.domElement.height);
    return out;
  }
  /** Things of the stage that are instanced but never part of a picture. */
  private get scenery(): Set<THREE.Object3D> {
    return new Set([this.clouds.object, this.parts.object, this.rings.object]);
  }
  /** Heads in a grid; `size` px each. */
  heads(list: readonly Head[], cols: number, size: number): HTMLCanvasElement {
    const { cam, fill, rows } = this.grid(list, cols);
    return this.snap(cols * size, rows * size, cam, fill);
  }
  /** The same while something moves: nobody waits for the GPU, the pixels come a few frames later. */
  headsLater(list: readonly Head[], cols: number, size: number): Promise<Raw> {
    const { cam, fill, rows } = this.grid(list, cols);
    return this.staged(fill, () => takePicture(this.renderer, this.scene, cam, cols * size, rows * size));
  }
  private grid(list: readonly Head[], cols: number): { cam: THREE.Camera; fill: () => void; rows: number } {
    const rows = Math.ceil(list.length / cols), cell = 1.62, tall = 0.42, e = 0.6, dist = 40;
    // no perspective: the heads at the ends of a row must look like those in its middle
    const cam = new THREE.OrthographicCamera((-cols * cell) / 2, (cols * cell) / 2, (rows * cell) / 2, (-rows * cell) / 2, 1, 200), { M } = this;
    cam.position.set(0, Math.sin(e) * dist, Math.cos(e) * dist);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const up = new THREE.Vector3(0, Math.cos(e), -Math.sin(e)), at = new THREE.Vector3();
    const fill = (): void => {
      list.forEach((o, i) => {
        const k = o.crown ? 0.8 : 0.9;
        at.copy(up).multiplyScalar(((rows - 1) / 2 - Math.floor(i / cols)) * cell - tall - (o.crown ? 0.12 : 0.06)).setX(((i % cols) - (cols - 1) / 2) * cell);
        poseMatrix(M, at.x, at.y, at.z, { size: k });
        this.field.add(o.v, o.mood ?? JOY, M);
        this.wardrobe.wear(o.v, M, { ...(o.id === undefined ? {} : { id: o.id }), crowned: !!o.crown });
        if (o.crown) this.crowns.add(at.x, at.y + (DIE.h + 0.02) * k, at.z - 0.1, k * 0.82, -0.1);
      });
    };
    return { cam, fill, rows };
  }
  /** All 28 accessories on one animal, seven in a row. */
  items(v: number, size: number): HTMLCanvasElement {
    return this.heads(ITEMS.map((i) => ({ v, id: i.id })), 7, size);
  }
  /** The six islands as little islets, each with the piece of its twist. */
  lands(size: number): HTMLCanvasElement {
    return this.landsBy((cam, fill, group) => this.snap(6 * size, size, cam, fill, group));
  }
  /** The same without a frame that waits for the GPU. */
  landsLater(size: number): Promise<Raw> {
    return this.landsBy((cam, fill, group) => this.staged(fill, () => takePicture(this.renderer, this.scene, cam, 6 * size, size), group));
  }
  private landsBy<T>(take: (cam: THREE.Camera, fill: () => void, group: THREE.Group) => T): T {
    const group = new THREE.Group(), cell = 3, e = 0.5, dist = 40, cam = new THREE.OrthographicCamera(-3 * cell, 3 * cell, cell / 2, -cell / 2, 1, 200), { M } = this;
    cam.position.set(0, Math.sin(e) * dist, Math.cos(e) * dist);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const x = (i: number): number => (i - 2.5) * cell, y = -0.12;
    THEMES.forEach((T, i) => {
      const m = createIslet(T, 1.14);
      m.position.set(x(i), y, 0);
      group.add(m);
    });
    const pic = take(cam, () => {
      const put = (kind: Parameters<Pieces['add']>[0], i: number, dx: number, dy: number, dz: number, s: number): void => {
        this.pieces.add(kind, M.makeRotationX(kind === 'ice' || kind === 'candy' ? 0.5 : 0).scale(this.Q.setScalar(s)).setPosition(x(i) + dx, y + 0.13 + dy, dz));
      };
      put('mush', 0, 0.12, 0, 0.55, 1.15);
      put('stick', 1, 0.1, 0, 0.5, 1.05);
      put('wheel', 1, 0.1, 1.05, 0.62, 1.15);
      put('cloud', 2, 0.25, 0.75, 0.6, 1.35);
      put('ice', 3, 0.1, 0.16, 0.45, 0.95);
      put('candy', 4, 0.1, 0.18, 0.45, 0.95);
      this.crowns.add(x(5) + 0.1, y + 0.2, 0.5, 1.5);
    }, group);
    this.trash.push(() => disposeAll(group));
    return pic;
  }

  /** Everything that never lies still: for tests and the frame-time report. */
  get stats(): Record<string, number> {
    const i = this.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries, sprites: this.parts.count };
  }
  get sadMood(): number {
    return SAD;
  }
  readonly party = PARTY;
}
