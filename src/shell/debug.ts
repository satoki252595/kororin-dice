/**
 * debug: `window.__dbg`, for testers, scripts and the smoke test. It exists only with ?dbg=1.
 *
 *   __dbg.state()            plain-data snapshot of the game
 *   __dbg.act(cmd)           the same command the touch handler would issue
 *   __dbg.start(seed, stage) restart with a seed (and a stage)
 *   __dbg.seed() / stage()   what is running
 *   __dbg.pause() / resume() resume() also clears a lifecycle pause (no tap needed)
 *   __dbg.speed(n)           1, 2, 4, 16 ...; returns the speed in effect
 *   __dbg.step(n)            run n ticks now (works while paused or frozen); returns the tick
 *   __dbg.freeze(on)         stop the sim, cosmetic time and CSS animations: every screenshot
 *                            of the same state is the same picture
 *   __dbg.fps() / fpsReset() { fps, meanMs, p95Ms, worst1pctMs, maxMs, frames }
 *   __dbg.audio()            state, level meter, layers, voices, files, errors
 *   __dbg.blank()            empty every painted canvas, as WebKit does (they must heal)
 *   __dbg.shell              rect, tick, pause reasons, quality level, heals, lost contexts
 */

import type { ShellAudio } from './audio';
import { isDebug } from './config';
import type { GlGuard } from './glguard';
import type { FpsMeter, FpsSnapshot } from './fps';
import type { Lifecycle } from './lifecycle';
import type { Loop } from './loop';
import type { QualityGovernor } from './quality';
import type { Repaints } from './repaint';
import type { GameRect, ViewportHandle } from './viewport';

export interface GameHooks {
  state: () => unknown;
  act: (cmd: unknown) => unknown;
  start: (seed: number, stage: number) => void;
  seed: () => number;
  stage: () => number;
  /** Anything else the game wants to expose. */
  [extra: string]: unknown;
}

export interface ShellRefs {
  loop: Loop;
  fps: FpsMeter;
  viewport: ViewportHandle;
  audio: ShellAudio;
  quality?: QualityGovernor;
  repaints?: Repaints;
  gl?: GlGuard;
  /** A getter, because the lifecycle is installed after the title. */
  lifecycle?: () => Lifecycle | null;
}

export interface DbgApi extends GameHooks {
  start(seed: number, stage?: number): void;
  pause(): void;
  resume(): void;
  speed(n: number): number;
  step(n?: number): number;
  freeze(on: boolean): void;
  fps(): FpsSnapshot;
  fpsReset(): void;
  audio(): Record<string, unknown>;
  blank(): number;
  shell(): {
    rect: GameRect;
    tick: number;
    paused: boolean;
    pauseReasons: string[];
    timeScale: number;
    qualityLevel: number;
    heals: number;
    lostCanvases: string[];
    lostContexts: number;
    droppedTicks: number;
  };
}

declare global {
  interface Window {
    __dbg?: DbgApi;
  }
}

/** Does nothing (and returns null) without ?dbg=1. */
export function registerDebug(shell: ShellRefs, game: GameHooks): DbgApi | null {
  if (!isDebug()) return null;
  const { loop, fps, audio } = shell;
  const api: DbgApi = {
    ...game,
    start: (seed, stage = 1) => {
      loop.rewindVisual();
      game.start(seed, stage);
    },
    pause: () => loop.pause('debug'),
    resume: () => {
      shell.lifecycle?.()?.resumeNow();
      loop.resumeAll();
    },
    speed: (n) => {
      loop.setSpeed(n);
      return loop.speed;
    },
    step: (n = 1) => loop.step(n),
    freeze: (on) => {
      loop.freeze(on);
      document.documentElement.classList.toggle('gs-frozen', on);
    },
    fps: () => fps.snapshot(),
    fpsReset: () => fps.reset(),
    audio: () => ({
      state: audio.state,
      time: audio.now(),
      session: (navigator as Navigator & { audioSession?: { type: string } }).audioSession?.type ?? null,
      soundOn: audio.soundOn,
      ...audio.meter(),
      track: audio.music.track,
      playing: audio.music.isPlaying,
      mix: audio.music.mix(),
      voices: audio.sfx.active,
      sfx: { ...audio.sfx.stats },
      loaded: audio.loaded(),
      ...audio.stats,
    }),
    blank: () => shell.repaints?.blankAll() ?? 0,
    shell: () => ({
      rect: shell.viewport.rect(),
      tick: loop.tick,
      paused: loop.paused,
      pauseReasons: loop.pauseReasons,
      timeScale: loop.timeScale,
      qualityLevel: shell.quality?.level ?? 0,
      heals: shell.repaints?.heals ?? 0,
      lostCanvases: shell.repaints?.lost() ?? [],
      lostContexts: shell.gl?.count ?? 0,
      droppedTicks: loop.droppedTicks,
    }),
  };
  window.__dbg = api;
  return api;
}
