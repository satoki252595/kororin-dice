/**
 * pwa: registers public/sw.js and applies updates only on a safe screen.
 *
 * A new release installs in the background and then WAITS. This page lets it take over only
 * when the game says the moment is safe, then reloads once. In the middle of play nothing
 * happens; the old release keeps running from its own complete cache.
 *
 *   const updates = registerPwa({ isSafe: () => screen === 'title' || screen === 'result' });
 *   updates.safeNow();       // call whenever a safe screen appears
 */

export interface PwaOptions {
  isSafe: () => boolean;
}

export interface PwaHandle {
  /** A safe screen is showing: apply a waiting update, if there is one. */
  safeNow(): void;
  readonly info: { waiting: boolean; applied: boolean; build: string };
}

export function ownBuild(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="game-build"]')?.content ?? '';
}

export function registerPwa(opts: PwaOptions): PwaHandle {
  const info = { waiting: false, applied: false, build: ownBuild() };
  let reg: ServiceWorkerRegistration | null = null;
  let reloadWanted = false;
  let reloading = false;

  const reload = (): void => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };

  const safeNow = (): void => {
    if (!opts.isSafe()) return;
    if (reloadWanted) return reload();
    const next = reg?.waiting;
    if (!next || !navigator.serviceWorker.controller) return;
    info.applied = true;
    next.postMessage({ type: 'take-over' }); // controllerchange follows, then the reload
  };

  const handle: PwaHandle = { safeNow, info };
  if (!('serviceWorker' in navigator) || import.meta.env.DEV || !location.protocol.startsWith('http')) return handle;
  const sw = navigator.serviceWorker;
  // The very first install also changes the controller; that page is already the current build.
  let hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    // Another tab may have let the update in while this one is in the middle of play.
    reloadWanted = true;
    safeNow();
  });

  const watch = (w: ServiceWorker | null): void => {
    w?.addEventListener('statechange', () => {
      if (w.state !== 'installed') return;
      info.waiting = !!sw.controller;
      safeNow();
    });
  };
  // Keeps the audio fill going. Not while an update takes over: a busy old worker holds that up.
  const hello = (): void => {
    if (!info.applied) sw.controller?.postMessage({ type: 'hello' });
  };
  sw.register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then((r) => {
      reg = r;
      info.waiting = !!r.waiting;
      r.addEventListener('updatefound', () => watch(r.installing));
      watch(r.installing);
      safeNow();
      // register() does not look for a new release when the URL is unchanged; ask explicitly.
      const check = (): void => {
        if (!info.applied) void r.update().catch(() => undefined);
      };
      check();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      hello();
    })
    .catch(() => undefined);
  sw.addEventListener('controllerchange', hello);
  return handle;
}
