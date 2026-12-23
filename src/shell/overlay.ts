/**
 * overlay: the full-screen tap overlays used by startGate and lifecycle, plus a toast.
 * Plain DOM over the canvas so they work before any game code runs. Large text, the whole
 * screen is the target (far above 44 pt).
 */

const STYLE_ID = 'gs-overlay-style';
const CSS = `
.gs-overlay{position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;
 justify-content:center;gap:14px;background:rgba(14,12,26,.72);color:#fff;cursor:pointer;
 touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;text-align:center}
.gs-overlay .gs-title{font-size:22px;font-weight:700;opacity:.9;padding:0 16px}
.gs-overlay .gs-label{font-size:28px;font-weight:800;letter-spacing:.04em;padding:18px 28px;min-height:44px;
 border-radius:999px;background:rgba(255,255,255,.14);box-shadow:0 0 0 2px rgba(255,255,255,.35) inset;
 animation:gs-pulse 1.6s ease-in-out infinite}
.gs-overlay .gs-link{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(var(--gs-safe-bottom,0px) + 12px);
 min-width:120px;min-height:44px;line-height:44px;padding:0 18px;color:#fff;font-size:16px;text-shadow:0 1px 3px rgba(0,0,0,.6)}
.gs-start-gate{background:linear-gradient(rgba(14,12,26,.05),rgba(14,12,26,.35))}
.gs-start-gate .gs-title{font-size:44px;opacity:1;text-shadow:0 3px 0 rgba(0,0,0,.35),0 0 18px rgba(0,0,0,.35)}
@keyframes gs-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
.gs-toast{position:absolute;left:50%;top:calc(var(--gs-safe-top,0px) + 60px);transform:translateX(-50%);z-index:30;
 width:max-content;max-width:calc(100% - 40px);padding:10px 16px;border-radius:14px;background:rgba(20,18,36,.86);color:#fff;
 font-size:15px;line-height:1.4;text-align:center;word-break:keep-all;overflow-wrap:anywhere;
 pointer-events:none;transition:opacity .6s ease;opacity:1}
.gs-toast.gs-hide{opacity:0}
html.gs-frozen *{animation-play-state:paused!important;transition:none!important}
@media (prefers-reduced-motion: reduce){.gs-overlay .gs-label{animation:none}}
`;

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

export interface TapOverlay {
  el: HTMLDivElement;
  remove(): void;
}

/**
 * Full-screen overlay that calls `onTap` once on a real tap (a `click`, which browsers only
 * fire for a press without a drag). `touchend` additionally calls `onTouchEnd`, which the
 * start gate uses to unlock audio as early as iOS allows.
 */
export function tapOverlay(
  parent: HTMLElement,
  opts: { label: string; title?: string; titleNode?: HTMLElement; content?: HTMLElement; className?: string; link?: { text: string; href: string }; onTap: () => void; onTouchEnd?: () => void },
): TapOverlay {
  ensureStyle();
  const el = document.createElement('div');
  el.className = `gs-overlay ${opts.className ?? ''}`.trim();
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', opts.label);
  if (opts.title) {
    const t = document.createElement('div');
    t.className = 'gs-title';
    if (opts.titleNode) t.append(opts.titleNode);
    else t.textContent = opts.title;
    el.appendChild(t);
  }
  if (opts.content) el.appendChild(opts.content);
  const l = document.createElement('div');
  l.className = 'gs-label';
  l.textContent = opts.label;
  el.appendChild(l);

  if (opts.link) {
    const a = document.createElement('a');
    a.className = 'gs-link';
    a.textContent = opts.link.text;
    a.href = opts.link.href;
    // the link is not a start tap
    for (const t of ['click', 'touchend']) a.addEventListener(t, (e) => e.stopPropagation());
    el.appendChild(a);
  }

  let done = false;
  const onClick = (e: Event): void => {
    e.stopPropagation();
    if (done) return;
    done = true;
    opts.onTap();
  };
  const onTouchEnd = (): void => opts.onTouchEnd?.();
  // Keep presses on the overlay away from the game's pointer handlers underneath.
  const stop = (e: Event): void => e.stopPropagation();
  el.addEventListener('click', onClick);
  el.addEventListener('touchend', onTouchEnd);
  el.addEventListener('pointerdown', stop);
  el.addEventListener('pointerup', stop);
  parent.appendChild(el);
  return {
    el,
    remove: () => {
      done = true;
      el.remove();
    },
  };
}

/** Small non-blocking message at the top; fades out after `ms`. */
export function toast(parent: HTMLElement, text: string, ms = 4000): HTMLDivElement {
  ensureStyle();
  const el = document.createElement('div');
  el.className = 'gs-toast';
  el.setAttribute('role', 'status');
  el.textContent = text;
  parent.appendChild(el);
  window.setTimeout(() => el.classList.add('gs-hide'), ms);
  window.setTimeout(() => el.remove(), ms + 700);
  return el;
}
