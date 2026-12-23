/**
 * Demo scene: 45 instanced rounded cubes with a soft shadow in three.js under a tilted camera;
 * every tap rolls one of them by 90 degrees. It shows how the shell, a sim, the sound and
 * three.js fit together. The real game replaces src/demo/ and src/sim/demo.ts; nothing else
 * depends on them.
 */
import manifest from '../audio/manifest.json';
import { bootGame, GAME, type App, type AudioManifest, type FrameInfo, type Game, type GameRect, type PointerHandlers } from '../shell';
import { COLS, createDemo, step, type Command, type DemoState } from '../sim/demo';
import { World } from './world';

interface SaveData {
  runs: number;
  bestChain: number;
}

class Demo implements Game {
  private readonly app: App<SaveData>;
  private readonly world: World;
  private sim: DemoState = createDemo(1);
  private queue: Command[] = [];
  private rect: GameRect;
  private fever = false;
  private dragging = false;

  constructor(app: App<SaveData>) {
    this.app = app;
    this.rect = app.viewport.rect();
    this.world = new World(app.viewport.canvas, app.repaints);
  }

  start(seed: number, stage: number): void {
    this.sim = createDemo(seed, stage);
    this.queue = [];
    this.fever = false;
    this.world.reset();
    this.app.audio.music.setIntensity(0);
  }
  seed = (): number => this.sim.seed;
  stage = (): number => this.sim.stage;

  state(): unknown {
    const { dice, tick, rolls, chain, heat } = this.sim;
    return { tick, rolls, chain, heat, dice: dice.map(({ c, r, top, front, roll }) => ({ c, r, top, front, rolling: !!roll })), yaw: this.world.yaw, draw: { ...this.world.info }, runs: this.app.save.data.runs };
  }

  act(cmd: unknown): unknown {
    this.queue.push(cmd as Command);
    return true;
  }

  /** For tests: where a cell is on the canvas, in CSS px. */
  readonly debug = {
    cellAt: (c: number, r: number): { x: number; y: number } => {
      const p = this.world.project(c, r);
      return { x: p.u * this.rect.width, y: p.v * this.rect.height };
    },
  };

  onStart(): void {
    this.app.save.data.runs++;
    this.app.save.write();
    this.start(Date.now() % 100000, 1); // outside the sim the clock may be used
  }

  onPause(): void {
    this.dragging = false;
  }

  readonly pointer: PointerHandlers = {
    tap: (p) => {
      const cell = this.world.pick(p.x / this.rect.width, p.y / this.rect.height);
      if (cell) this.act({ t: 'tap', ...cell });
      this.app.audio.sfx.play('tap');
    },
    dragStart: () => {
      this.dragging = true;
      this.app.audio.sfx.play('throw');
      this.app.bullet.begin(performance.now());
    },
    dragMove: (p, start) => {
      this.world.yaw = Math.max(-0.5, Math.min(0.5, ((start.x - p.x) / this.rect.width) * 1.2));
    },
    dragEnd: () => this.letGo(),
    cancel: () => this.letGo(),
  };

  private letGo(): void {
    this.dragging = false;
    this.app.bullet.end(performance.now());
  }

  update(): void {
    const { audio, save, loop } = this.app;
    const cmds = this.queue;
    this.queue = [];
    step(this.sim, cmds);
    this.world.tick();
    if (!this.dragging) this.world.yaw *= 0.86;
    for (const e of this.sim.events) {
      const d = this.sim.dice[e.die]!;
      const pan = (d.c / (COLS - 1)) * 1.2 - 0.6;
      if (e.t === 'roll') {
        audio.sfx.play('roll', { pan });
        if (e.chain + 1 > save.data.bestChain) save.data.bestChain = e.chain + 1;
      } else {
        audio.sfx.play('land', { pan, gain: 0.8 });
        audio.sfx.play('chime', { step: Math.max(0, e.chain - 1), pan });
        this.world.joy[e.die] = 1;
        this.world.puff(e.c, e.r);
        if (e.chain >= 5) loop.hitStop(40);
      }
    }
    const fever = this.sim.heat > (this.fever ? 0.15 : 0.7);
    if (fever !== this.fever) {
      this.fever = fever;
      audio.music.setIntensity(fever ? 1 : 0, fever ? {} : { fadeS: 2 });
      if (fever) {
        audio.sfx.play('fever');
        this.world.joy.fill(1);
      }
    }
  }

  resize(rect: GameRect): void {
    this.rect = rect;
    this.world.resize(rect);
  }

  render(alpha: number, info: FrameInfo): void {
    this.world.draw(this.sim, alpha, info.visualTime);
  }
  // restoreGl is not needed: three.js builds its own GPU objects again, and the shell uploads
  // the painted textures.
}

document.title = GAME.title;
bootGame<SaveData>({
  audio: manifest as unknown as AudioManifest,
  track: 'island',
  save: { version: 1, defaults: () => ({ runs: 0, bestChain: 0 }) },
  create: (app) => new Demo(app),
});
