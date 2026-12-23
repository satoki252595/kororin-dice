/**
 * viewport: sizes the game from `window.visualViewport` (never 100vh / 100dvh).
 *
 * The game rectangle is the WHOLE visible page (under the notch and the home bar too, so the
 * world never shows bars), as a portrait column at most `maxWidth` (480) CSS px wide, centred
 * on wide windows. `rect.hud` is the part of it inside the safe areas, in canvas coordinates:
 * put text, buttons and everything the thumb must reach there. The canvas backing store is CSS
 * size x devicePixelRatio, capped at 2 and at `setMaxDpr()` (the quality step-down uses it).
 * Re-layout runs on visualViewport resize and scroll, window resize and orientation change.
 * The page cannot scroll, bounce, zoom, select text or open a long-press menu.
 * `context: 'none'` leaves the canvas free for WebGL2 or three.js; with '2d' the shell keeps a
 * dpr transform so you draw in CSS px.
 *
 * `solveGameRect` is the pure part (unit-tested); `mountViewport` is the DOM part.
 */

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ViewportInput {
  /** visualViewport.width / height, CSS px. */
  width: number;
  height: number;
  /** visualViewport.offsetLeft / offsetTop, CSS px. */
  offsetLeft: number;
  offsetTop: number;
  safe: Insets;
  devicePixelRatio: number;
}

export interface GameRect {
  /** Game column in CSS px, in layout-viewport (position: fixed) coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** devicePixelRatio after the cap. */
  dpr: number;
  /** Canvas backing-store size in device px. */
  pixelWidth: number;
  pixelHeight: number;
  /** The safe-area part of the column in canvas CSS px (0,0 = the canvas corner). */
  hud: { x: number; y: number; width: number; height: number };
  /** The visible page the rectangle was solved from. */
  view: { width: number; height: number; offsetLeft: number; offsetTop: number };
  safe: Insets;
}

export interface SolveOptions {
  maxWidth?: number;
  maxDpr?: number;
}

export const DEFAULT_MAX_WIDTH = 480;
export const DEFAULT_MAX_DPR = 2;

const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export function solveGameRect(v: ViewportInput, opts: SolveOptions = {}): GameRect {
  const maxWidth = opts.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxDpr = opts.maxDpr ?? DEFAULT_MAX_DPR;
  const safe = sanitizeInsets(v.safe);
  const vw = finiteOr(v.width, 0);
  const vh = finiteOr(v.height, 0);
  const width = Math.min(Math.max(0, vw), maxWidth);
  const height = Math.max(0, vh);
  const side = (Math.max(0, vw) - width) / 2;
  const x = finiteOr(v.offsetLeft, 0) + side;
  const y = finiteOr(v.offsetTop, 0);
  const hudL = Math.max(0, safe.left - side);
  const hudR = Math.max(0, safe.right - side);
  // a cap below 1 (the lowest quality step) is allowed; the device's own ratio is at least 1
  const dpr = Math.min(maxDpr, Math.max(1, finiteOr(v.devicePixelRatio, 1)));
  return {
    x,
    y,
    width,
    height,
    dpr,
    pixelWidth: Math.max(1, Math.round(width * dpr)),
    pixelHeight: Math.max(1, Math.round(height * dpr)),
    hud: {
      x: hudL,
      y: Math.min(height, safe.top),
      width: Math.max(0, width - hudL - hudR),
      height: Math.max(0, height - safe.top - safe.bottom),
    },
    view: { width: vw, height: vh, offsetLeft: finiteOr(v.offsetLeft, 0), offsetTop: finiteOr(v.offsetTop, 0) },
    safe,
  };
}

export function sameRect(a: GameRect | null, b: GameRect): boolean {
  return (
    a !== null &&
    a.x === b.x &&
    a.y === b.y &&
    a.width === b.width &&
    a.height === b.height &&
    a.pixelWidth === b.pixelWidth &&
    a.pixelHeight === b.pixelHeight &&
    a.dpr === b.dpr &&
    a.hud.x === b.hud.x &&
    a.hud.y === b.hud.y &&
    a.hud.width === b.hud.width &&
    a.hud.height === b.hud.height &&
    a.view.offsetLeft === b.view.offsetLeft &&
    a.view.offsetTop === b.view.offsetTop &&
    a.view.width === b.view.width &&
    a.view.height === b.view.height
  );
}

function finiteOr(n: number, d: number): number {
  return Number.isFinite(n) ? n : d;
}

function sanitizeInsets(s: Insets | undefined): Insets {
  if (!s) return { ...ZERO };
  return {
    top: Math.max(0, finiteOr(s.top, 0)),
    right: Math.max(0, finiteOr(s.right, 0)),
    bottom: Math.max(0, finiteOr(s.bottom, 0)),
    left: Math.max(0, finiteOr(s.left, 0)),
  };
}

// ---------------------------------------------------------------- DOM part

export interface ViewportOptions extends SolveOptions {
  /** '2d' (default) or 'none' when the game takes its own WebGL2 context on the canvas. */
  context?: '2d' | 'none';
  /** Colour around the game column. Default #15131f. */
  backdrop?: string;
  /** Called after every change of the game rectangle (also once at mount). */
  onResize?: (rect: GameRect) => void;
}

export interface ViewportHandle {
  /** Fixed element covering the visible page; overlays (gate, resume) live here. */
  root: HTMLDivElement;
  canvas: HTMLCanvasElement;
  /** Null with `context: 'none'`. */
  ctx: CanvasRenderingContext2D | null;
  rect(): GameRect;
  /** Cap the canvas resolution (dynamic resolution step-down); re-layouts at once. */
  setMaxDpr(dpr: number): void;
  /** Client (pointer event) coordinates to canvas CSS px. */
  toLocal(clientX: number, clientY: number): { x: number; y: number };
  /** Re-apply the dpr transform after you changed it. */
  resetTransform(): void;
  /** Force a re-measure now. */
  refresh(): void;
  destroy(): void;
}

const STYLE_ID = 'gs-shell-style';
const VIEWPORT_META =
  'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';

const BASE_CSS = `
html{height:100%;overflow:hidden;overscroll-behavior:none;-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{position:fixed;inset:0;margin:0;padding:0;overflow:hidden;overscroll-behavior:none;
 touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;
 -webkit-tap-highlight-color:transparent;background:var(--gs-backdrop,#15131f);
 font-family:-apple-system,BlinkMacSystemFont,"Hiragino Maru Gothic ProN","Hiragino Sans","Yu Gothic",system-ui,sans-serif}
#gs-root{position:fixed;left:0;top:0;overflow:hidden;touch-action:none;background:var(--gs-backdrop,#15131f)}
#gs-root canvas{position:absolute;display:block;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.gs-safe-probe{position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;
 padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}
`;

/** Insert the shell's page CSS and viewport meta once. Safe to call repeatedly. */
export function ensurePageSetup(): void {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = BASE_CSS;
    document.head.appendChild(style);
  }
  let meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'viewport';
    document.head.appendChild(meta);
  }
  if (!meta.content.includes('viewport-fit=cover')) meta.content = VIEWPORT_META;
}

export function readSafeInsets(probe: HTMLElement): Insets {
  const cs = getComputedStyle(probe);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}

export function readViewport(probe: HTMLElement): ViewportInput {
  const vv = window.visualViewport;
  return {
    width: vv ? vv.width : window.innerWidth,
    height: vv ? vv.height : window.innerHeight,
    offsetLeft: vv ? vv.offsetLeft : 0,
    offsetTop: vv ? vv.offsetTop : 0,
    safe: readSafeInsets(probe),
    devicePixelRatio: window.devicePixelRatio || 1,
  };
}

export function mountViewport(opts: ViewportOptions = {}): ViewportHandle {
  ensurePageSetup();
  if (opts.backdrop) document.documentElement.style.setProperty('--gs-backdrop', opts.backdrop);

  const root = document.createElement('div');
  root.id = 'gs-root';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', 'game');
  root.appendChild(canvas);
  const probe = document.createElement('div');
  probe.className = 'gs-safe-probe';
  document.body.appendChild(probe);
  document.body.appendChild(root);

  const ctx = opts.context === 'none' ? null : canvas.getContext('2d', { alpha: false });
  if (opts.context !== 'none' && !ctx) throw new Error('Canvas 2D is not available');
  const deviceCap = opts.maxDpr ?? DEFAULT_MAX_DPR;
  let maxDpr = deviceCap;

  let current: GameRect | null = null;
  let pending = 0;
  const timers: number[] = [];

  const apply = (): void => {
    pending = 0;
    const r = solveGameRect(readViewport(probe), { ...opts, maxDpr });
    if (sameRect(current, r)) return;
    const resized = !current || current.pixelWidth !== r.pixelWidth || current.pixelHeight !== r.pixelHeight;
    current = r;
    const rs = root.style;
    rs.left = `${r.view.offsetLeft}px`;
    rs.top = `${r.view.offsetTop}px`;
    rs.width = `${r.view.width}px`;
    rs.height = `${r.view.height}px`;
    const cs = canvas.style;
    cs.left = `${r.x - r.view.offsetLeft}px`;
    cs.top = `${r.y - r.view.offsetTop}px`;
    cs.width = `${r.width}px`;
    cs.height = `${r.height}px`;
    if (resized) {
      canvas.width = r.pixelWidth;
      canvas.height = r.pixelHeight;
    }
    ctx?.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
    // The HUD layer (plain DOM) uses these to stay inside the column and the safe areas.
    rs.setProperty('--gs-col-x', `${r.x - r.view.offsetLeft}px`);
    rs.setProperty('--gs-col-w', `${r.width}px`);
    rs.setProperty('--gs-safe-top', `${r.hud.y}px`);
    rs.setProperty('--gs-safe-bottom', `${r.height - r.hud.y - r.hud.height}px`);
    rs.setProperty('--gs-safe-left', `${r.hud.x}px`);
    rs.setProperty('--gs-safe-right', `${r.width - r.hud.x - r.hud.width}px`);
    // iOS can leave the layout viewport scrolled after a toolbar or keyboard change.
    if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
    opts.onResize?.(r);
  };

  const schedule = (): void => {
    if (!pending) pending = requestAnimationFrame(apply);
  };
  const onOrientation = (): void => {
    schedule();
    // iOS reports stale sizes right after rotating; measure again a little later.
    timers.push(window.setTimeout(schedule, 120), window.setTimeout(schedule, 500));
  };
  const blockGesture = (e: Event): void => e.preventDefault();
  const blockMenu = (e: Event): void => e.preventDefault();
  // A second finger must not start a pinch (iOS ignores user-scalable=no).
  const blockPinch = (e: TouchEvent): void => {
    if (e.touches.length > 1 && e.cancelable) e.preventDefault();
  };

  const vv = window.visualViewport;
  vv?.addEventListener('resize', schedule);
  vv?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', onOrientation);
  // Safari pinch-zoom gestures and long-press menus.
  document.addEventListener('gesturestart', blockGesture, { passive: false } as AddEventListenerOptions);
  document.addEventListener('touchmove', blockPinch, { passive: false });
  root.addEventListener('contextmenu', blockMenu);
  root.addEventListener('selectstart', blockMenu);
  root.addEventListener('dblclick', blockMenu);

  apply();

  return {
    root,
    canvas,
    ctx,
    rect: () => current as GameRect,
    toLocal: (clientX, clientY) => {
      const r = current as GameRect;
      return { x: clientX - r.x, y: clientY - r.y };
    },
    resetTransform: () => {
      if (current) ctx?.setTransform(current.dpr, 0, 0, current.dpr, 0, 0);
    },
    setMaxDpr: (dpr) => {
      const next = Math.max(0.5, Math.min(deviceCap, dpr));
      if (next === maxDpr) return;
      maxDpr = next;
      apply();
    },
    refresh: apply,
    destroy: () => {
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', onOrientation);
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('touchmove', blockPinch);
      root.removeEventListener('contextmenu', blockMenu);
      timers.forEach((t) => clearTimeout(t));
      if (pending) cancelAnimationFrame(pending);
      root.remove();
      probe.remove();
    },
  };
}
