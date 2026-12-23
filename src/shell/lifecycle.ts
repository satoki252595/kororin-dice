/**
 * lifecycle: pause when the page is hidden (`visibilitychange`) or on `pagehide`; resume only
 * after a tap on a visible overlay 「タップで さいかい」, which also resumes audio inside the tap.
 * Coming back to the tab never auto-resumes.
 *
 * Install it after the start gate (there is nothing to pause before the game starts).
 * `pause('user')` shows the same overlay for a game's own pause button if wanted.
 */

import type { ShellAudio } from './audio';
import { tapOverlay, type TapOverlay } from './overlay';

export const RESUME_LABEL = 'タップで さいかい';

export type PauseReason = 'hidden' | 'pagehide' | 'user';

export interface LifecycleOptions {
  /** Usually `viewport.root`. */
  parent: HTMLElement;
  audio?: ShellAudio;
  /**
   * Stop the game (e.g. `loop.pause('lifecycle')`), drop anything the finger holds (the
   * overlay takes the next touches) and save if needed.
   */
  onPause: (reason: PauseReason) => void;
  /** Continue the game (e.g. `loop.resume('lifecycle')`). */
  onResume: () => void;
  label?: string;
  /** What the pause screen shows above the label (settings, the team); made at every pause. */
  content?: () => HTMLElement | undefined;
}

export interface Lifecycle {
  readonly paused: boolean;
  /** Pause now and show the resume overlay. */
  pause(reason?: PauseReason): void;
  /** Resume without a tap (debug / scripted runs). Audio resumes only if a tap allows it. */
  resumeNow(): void;
  dispose(): void;
}

export function installLifecycle(opts: LifecycleOptions): Lifecycle {
  let overlay: TapOverlay | null = null;
  let paused = false;

  const resumeNow = (): void => {
    if (!paused) return;
    paused = false;
    overlay?.remove();
    overlay = null;
    opts.onResume();
  };

  const pause = (reason: PauseReason = 'user'): void => {
    if (paused) return;
    paused = true;
    opts.onPause(reason);
    opts.audio?.suspend();
    const content = opts.content?.();
    overlay = tapOverlay(opts.parent, {
      ...(content ? { content } : {}),
      label: opts.label ?? RESUME_LABEL,
      className: 'gs-resume',
      onTap: () => {
        // resume() only asks; the game goes on whether or not the sound comes back
        opts.audio?.resume();
        resumeNow();
      },
    });
  };

  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') pause('hidden');
  };
  const onPageHide = (): void => pause('pagehide');

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  if (document.visibilityState === 'hidden') pause('hidden');

  return {
    get paused() {
      return paused;
    },
    pause,
    resumeNow,
    dispose: () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      overlay?.remove();
    },
  };
}
