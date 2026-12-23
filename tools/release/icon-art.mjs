// Placeholder icon art of kororin-dice: one smiling die on an island in the sun. The production
// worker replaces it; icons.mjs only needs `icon(zoom)` (512x512) and `card()` (1200x630).
// A die seen from above the front corner; `c` = [top, left, right] colours.
const die = (x, y, s, c, tilt = 0) => `
<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${s})" stroke-linejoin="round">
  <path d="M0-100L92-52V52L0 104L-92 52V-52z" fill="#43304f" stroke="#43304f" stroke-width="34"/>
  <path d="M0-100L92-52L0-2L-92-52z" fill="${c[0]}" stroke="${c[0]}" stroke-width="14"/>
  <path d="M-92-46L-3 5V100L-92 50z" fill="${c[1]}" stroke="${c[1]}" stroke-width="14"/>
  <path d="M92-46L3 5V100L92 50z" fill="${c[2]}" stroke="${c[2]}" stroke-width="14"/>
  <g fill="#43304f"><ellipse cx="-26" cy="-56" rx="9" ry="8"/><ellipse cx="26" cy="-56" rx="9" ry="8"/><path d="M-13-42Q0-28 13-42" fill="none" stroke="#43304f" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="-70" cy="-10" rx="9" ry="12"/><ellipse cx="-26" cy="66" rx="9" ry="12"/>
  <ellipse cx="70" cy="-10" rx="9" ry="12"/><ellipse cx="48" cy="28" rx="9" ry="12"/><ellipse cx="26" cy="66" rx="9" ry="12"/></g>
  <g fill="#ff7a8a" opacity=".6"><ellipse cx="-48" cy="-46" rx="10" ry="6"/><ellipse cx="48" cy="-46" rx="10" ry="6"/></g>
</g>`;
const RED = ['#ffb3a3', '#ff8f7a', '#f0705c'];
const YEL = ['#ffe79a', '#ffd25e', '#f0b63a'];
const BLU = ['#b2e0ff', '#79c8ff', '#4fa9ea'];
const sky = (id, w, h) => `
<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4cbcf0"/><stop offset=".62" stop-color="#b4ecff"/><stop offset=".63" stop-color="#52cbe2"/><stop offset="1" stop-color="#27a0c9"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#${id})"/>`;
const scene = `
  <ellipse cx="256" cy="424" rx="206" ry="62" fill="#e0b478"/><ellipse cx="256" cy="402" rx="206" ry="62" fill="#8fd668"/>
  <ellipse cx="256" cy="398" rx="150" ry="36" fill="#6fba50" opacity=".7"/>
  ${die(256, 252, 1.42, RED, -7)}`;

export const icon = (zoom) => `${sky('n', 512, 512)}<g transform="translate(256 262) scale(${zoom}) translate(-256 -262)">${scene}</g>`;
export const card = () => `${sky('c', 1200, 630)}<g transform="translate(330 -56) scale(1.05)">${scene}</g>
  ${die(190, 330, 0.72, YEL, 12)}${die(1010, 330, 0.72, BLU, -14)}`;
