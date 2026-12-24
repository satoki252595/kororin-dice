/**
 * startGate: the title. Always 「タップで スタート」, because on iOS only a tap (not a drag) can
 * unlock audio. On the tap it asks for audio and starts the game AT ONCE: the game never waits
 * for the sound. If the sound could not start, every later tap tries again (ShellAudio does it).
 *
 * The silent-switch hint is shown only where the switch can mute the game, i.e. where
 * navigator.audioSession does not exist (iOS 16 and older).
 */

import type { ShellAudio } from './audio';
import { tapOverlay, toast } from './overlay';

export const START_LABEL = 'タップで スタート';
export const SILENT_HINT = 'おとが でないときは マナーモードを かくにん';

export interface StartGateOptions {
  /** Usually `viewport.root`. */
  parent: HTMLElement;
  audio: ShellAudio;
  onStart: () => void;
  title?: string;
  label?: string;
  /** Drawn instead of the plain title text (a logo), and anything between title and label. */
  titleNode?: HTMLElement;
  content?: HTMLElement;
  /** Link at the bottom, e.g. the credits page. */
  link?: { text: string; href: string };
}

let hintShown = false;

function silentSwitchCanMute(): boolean {
  const nav = navigator as Navigator & { audioSession?: unknown };
  return /iP(hone|ad|od)/.test(nav.userAgent) && !nav.audioSession;
}

export function showStartGate(opts: StartGateOptions): { el: HTMLElement; dispose(): void } {
  const ov = tapOverlay(opts.parent, {
    label: opts.label ?? START_LABEL,
    ...(opts.title !== undefined ? { title: opts.title } : {}),
    ...(opts.titleNode ? { titleNode: opts.titleNode } : {}),
    ...(opts.content ? { content: opts.content } : {}),
    ...(opts.link ? { link: opts.link } : {}),
    className: 'gs-start-gate',
    onTouchEnd: () => opts.audio.unlock(),
    onTap: () => {
      opts.audio.unlock();
      ov.remove();
      if (!hintShown && silentSwitchCanMute()) {
        hintShown = true;
        toast(opts.parent, SILENT_HINT, 4000);
      }
      opts.onStart();
    },
  });
  return { el: ov.el, dispose: ov.remove };
}
