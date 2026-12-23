// Icon and card art of はなころダイス, made of the game's own 3D cast. `sheet` is the picture that
// __dbg.cast() of the running game returns: cells of S px, columns = the six animals, rows = moods
// (0 calm, 1 joy, 2 wow, 3 sad) and a last row of flowers and the crown.
const S = 512, W = S * 6, H = S * 5;
const PIYO = 0, JOY = 1, EXTRA = 4, OPEN = 3, CROWN = 4;

let clips = 0;
/** One cell of the sheet with its middle at (x, y). */
const cell = (sheet, col, row, x, y, size, rot = 0) => {
  const id = `c${clips++}`, k = size / S;
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${k}) translate(${-S / 2} ${-S / 2})"><clipPath id="${id}"><rect width="${S}" height="${S}"/></clipPath><g clip-path="url(#${id})"><image href="${sheet}" x="${-col * S}" y="${-row * S}" width="${W}" height="${H}"/></g></g>`;
};
const rays = (x, y, r, n) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2, p = (d) => `${(x + Math.cos(a + d) * r).toFixed(1)} ${(y + Math.sin(a + d) * r).toFixed(1)}`;
  return `<path d="M${x} ${y}L${p(-0.12)}L${p(0.12)}z"/>`;
}).join('');
const sky = (w, h, x, y) => `<defs><linearGradient id="sky${w}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f86ff"/><stop offset=".6" stop-color="#72c9ff"/><stop offset="1" stop-color="#e4fbff"/></linearGradient>
<linearGradient id="lawn${w}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a6e85a"/><stop offset="1" stop-color="#5cc13a"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#sky${w})"/><g fill="#fff" opacity=".28">${rays(x, y, w, 14)}</g>`;

export const icon = (zoom, sheet) => `${sky(512, 512, 256, 270)}
<ellipse cx="256" cy="560" rx="420" ry="170" fill="url(#lawn512)"/>
<g transform="translate(256 262) scale(${zoom}) translate(-256 -262)">
${cell(sheet, OPEN, EXTRA, 78, 408, 190, -10)}${cell(sheet, OPEN, EXTRA, 434, 408, 190, 10)}
${cell(sheet, PIYO, JOY, 256, 296, 500)}${cell(sheet, CROWN, EXTRA, 256, 126, 250)}</g>`;

export const card = (sheet) => `${sky(1200, 630, 600, 300)}
<ellipse cx="600" cy="700" rx="900" ry="250" fill="url(#lawn1200)"/>
${cell(sheet, OPEN, EXTRA, 70, 500, 220, -10)}${cell(sheet, OPEN, EXTRA, 1130, 500, 220, 10)}
${[1, 2, 3, 4, 5, 0].map((v, i) => cell(sheet, v, JOY, 150 + i * 180, i === 2 || i === 3 ? 388 : 414, 350, (i - 2.5) * 2)).join('')}`;
