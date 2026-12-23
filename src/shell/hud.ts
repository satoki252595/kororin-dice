/**
 * hud: round DOM buttons inside the safe area (sound, pause, anything the game adds). 48 px,
 * so they are above the 44 pt minimum. Presses on them never reach the canvas. They lie above
 * the title and the pause overlay, so the sound can be switched there as well.
 */

const STYLE_ID = 'gs-hud-style';
const CSS = `
.gs-hud{position:absolute;z-index:25;display:flex;gap:8px;top:calc(var(--gs-safe-top,0px) + 8px);
 right:calc(100% - var(--gs-col-x,0px) - var(--gs-col-w,100%) + var(--gs-safe-right,0px) + 8px)}
.gs-btn{width:48px;height:48px;padding:0;border:0;border-radius:50%;background:rgba(20,18,36,.42);color:#fff;
 display:grid;place-items:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent;cursor:pointer}
.gs-btn:active{transform:scale(.92)}
.gs-btn svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
`;

export const ICONS = {
  soundOn: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z" fill="currentColor"/><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  soundOff: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>',
  pause: '<path d="M9 6v12M15 6v12" stroke-width="3.600"/>',
} as const;

export interface HudButton {
  el: HTMLButtonElement;
  show(on: boolean): void;
  /** Change the icon and the label read by VoiceOver. */
  set(icon: string, label: string): void;
}

export interface Hud {
  el: HTMLDivElement;
  button(icon: string, label: string, onTap: () => void): HudButton;
}

export function createHud(parent: HTMLElement): Hud {
  if (!document.getElementById(STYLE_ID)) {
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  const el = document.createElement('div');
  el.className = 'gs-hud';
  parent.appendChild(el);
  return {
    el,
    button(icon, label, onTap) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gs-btn';
      const set = (i: string, l: string): void => {
        b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg>`;
        b.setAttribute('aria-label', l);
      };
      set(icon, label);
      b.addEventListener('click', onTap);
      el.appendChild(b);
      return { el: b, set, show: (on) => void (b.style.visibility = on ? '' : 'hidden') };
    },
  };
}
