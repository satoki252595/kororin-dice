/**
 * glguard: survive a lost WebGL context (iOS drops it under memory pressure or after a long
 * time in the background). While it is lost the game is paused; when the browser gives it back
 * the game rebuilds its GPU objects in `onRestore`. If it does not come back within 4 s, an
 * overlay offers a reload; the save is written before that.
 *
 * three.js rebuilds its own buffers, programs and textures; there `onRestore` only has to call
 * `repaints.uploadAll()` and refresh render targets. A hand-written renderer rebuilds everything.
 */

import { tapOverlay, type TapOverlay } from './overlay';

export interface GlGuardOptions {
  canvas: HTMLCanvasElement;
  parent: HTMLElement;
  onLost: () => void;
  onRestore: () => void;
  /** Called right before the reload the player asked for. */
  beforeReload?: () => void;
  waitMs?: number;
}

export interface GlGuard {
  readonly lost: boolean;
  /** Lost contexts since the page loaded. */
  readonly count: number;
  dispose(): void;
}

export const RELOAD_LABEL = 'タップで もういちど';

export function installGlGuard(opts: GlGuardOptions): GlGuard {
  let lost = false;
  let count = 0;
  let timer = 0;
  let overlay: TapOverlay | null = null;

  const onLost = (e: Event): void => {
    e.preventDefault(); // without this the context is never restored
    if (lost) return;
    lost = true;
    count++;
    opts.onLost();
    timer = window.setTimeout(() => {
      overlay = tapOverlay(opts.parent, {
        label: RELOAD_LABEL,
        className: 'gs-gl-lost',
        onTap: () => {
          opts.beforeReload?.();
          location.reload();
        },
      });
    }, opts.waitMs ?? 4000);
  };
  const onRestored = (): void => {
    clearTimeout(timer);
    overlay?.remove();
    overlay = null;
    lost = false;
    opts.onRestore();
  };
  opts.canvas.addEventListener('webglcontextlost', onLost);
  opts.canvas.addEventListener('webglcontextrestored', onRestored);
  return {
    get lost() {
      return lost;
    },
    get count() {
      return count;
    },
    dispose: () => {
      clearTimeout(timer);
      opts.canvas.removeEventListener('webglcontextlost', onLost);
      opts.canvas.removeEventListener('webglcontextrestored', onRestored);
    },
  };
}
