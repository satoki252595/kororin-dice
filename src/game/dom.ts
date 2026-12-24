/** Small helpers for the screens. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, html = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
};
export function button(cls: string, parent: HTMLElement, html: string, run: (e: MouseEvent) => void): HTMLButtonElement {
  const b = el('button', cls, parent, html);
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
}
export const stars = (n: number, of = 5): string => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n));
export const bar = (share: number): string => `<div class="meter"><i style="transform:scaleX(${Math.max(0.03, Math.min(1, share)).toFixed(3)})"></i></div>`;
export const flagPic = (n: number): string => `<svg class="flag" viewBox="0 0 48 48"><path d="M12 5v39" stroke="#3b2470" stroke-width="5" stroke-linecap="round"/><path d="M14 7h28l-7 10 7 10H14z" fill="#f0367c" stroke="#3b2470" stroke-width="3" stroke-linejoin="round"/><text x="25" y="22.500" font-size="15" font-weight="900" text-anchor="middle" fill="#fff">${n}</text></svg>`;
