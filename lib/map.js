// Draws a top-down map from rows of letters, one letter per square. No grid lines:
// Tableslayer works best without them.
import { seeded } from './random.js';

export const SQUARE = 80;
export const TERRAIN = { '.': 'grass', ',': 'path', s: 'sand', k: 'cave floor', '#': 'rock', '~': 'water', T: 'tree', P: 'pine' };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v) => Number(v.toFixed(1));

// A wobbly closed shape, for anything natural.
function blob(random, cx, cy, rx, ry = rx, wobble = 0.16, points = 11) {
  const p = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * Math.PI * 2;
    const r = 1 - wobble + random() * wobble * 2;
    return [cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r];
  });
  const mid = (a, b) => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`;
  return `M${mid(p.at(-1), p[0])}${p.map((q, i) => `Q${n(q[0])} ${n(q[1])} ${mid(q, p[(i + 1) % points])}`).join('')}Z`;
}

function tree(random, cx, cy) {
  const x = cx + (random() - 0.5) * 14;
  const y = cy + (random() - 0.5) * 14;
  const r = 41 + random() * 9;
  const [dark, mid, light] = [['#2c5130', '#3f7040', '#5f9150'], ['#35562a', '#4c7537', '#6f9a4a'], ['#274a3a', '#386a4e', '#548a62']][Math.floor(random() * 3)];
  return `<path d="${blob(random, x + 7, y + 10, r)}" fill="#14241a" opacity=".35"/>`
    + `<path d="${blob(random, x, y, r)}" fill="${dark}"/>`
    + `<path d="${blob(random, x - 4, y - 5, r * 0.76, r * 0.76, 0.22)}" fill="${mid}"/>`
    + `<path d="${blob(random, x - 9, y - 11, r * 0.42, r * 0.42, 0.3)}" fill="${light}"/>`;
}

function pine(random, cx, cy) {
  const star = (r, turn) => Array.from({ length: 22 }, (_, i) => {
    const a = turn + (i / 22) * Math.PI * 2;
    const q = i % 2 ? r * 0.62 : r;
    return `${n(cx + Math.cos(a) * q)},${n(cy + Math.sin(a) * q)}`;
  }).join(' ');
  const t = random();
  return `<polygon points="${star(47, t)}" transform="translate(7 10)" fill="#14241a" opacity=".35"/>`
    + `<polygon points="${star(47, t)}" fill="#174a4c"/><polygon points="${star(33, t + 0.14)}" fill="#26696a"/>`
    + `<polygon points="${star(19, t)}" fill="#4c9490"/><circle cx="${n(cx)}" cy="${n(cy)}" r="4" fill="#cfe8dc"/>`;
}

// Each object is drawn around 0,0 in a box 100 wide.
const shadow = (d) => `<path d="${d}" transform="translate(4 6)" fill="#14241a" opacity=".35"/>`;
const rock = (r, rx, ry, wobble = 0.1) => {
  const d = blob(r, 0, 0, rx, ry, wobble);
  return `${shadow(d)}<path d="${d}" fill="#767a78"/><path d="${blob(r, -3, -4, rx * 0.82, ry * 0.8, wobble)}" fill="#969a95"/><path d="${blob(r, -6, -8, rx * 0.55, ry * 0.5, wobble)}" fill="#b3b6ae"/>`;
};
const paw = (colour) => `<g fill="${colour}"><ellipse cx="0" cy="7" rx="11" ry="9"/><circle cx="-13" cy="-4" r="4.5"/><circle cx="-5" cy="-11" r="5"/><circle cx="5" cy="-11" r="5"/><circle cx="13" cy="-4" r="4.5"/></g>`;
const DRAW = {
  den: (r) => {
    const d = blob(r, 0, -4, 46, 40, 0.1);
    const twigs = Array.from({ length: 26 }, () => {
      const a = r() * Math.PI * 2;
      const q = 12 + r() * 24;
      const x = Math.cos(a) * q;
      const y = Math.sin(a) * q * 0.85 - 5;
      return `<path d="M${n(x)} ${n(y)}l${n((r() - 0.5) * 26)} ${n((r() - 0.5) * 18)}" stroke="${r() < 0.5 ? '#5a4024' : '#b08a55'}"/>`;
    }).join('');
    return `${shadow(d)}<path d="${d}" fill="#7b5b36"/><path d="${blob(r, -3, -9, 36, 29, 0.14)}" fill="#96733f"/><g stroke-width="2.4" stroke-linecap="round">${twigs}</g><path d="M-15 38V22a15 15 0 0 1 30 0v16z" fill="#21170f"/>`;
  },
  ledge: (r) => `${rock(r, 47, 34, 0.08)}<path d="M-30 12L-8 19L14 13L33 17M-20 -14L2 -9L20 -15" fill="none" stroke="#666a67" stroke-width="2.5"/>`,
  foodstone: (r) => `${rock(r, 42, 38, 0.06)}<circle cy="-3" r="25" fill="#c9c9bd" stroke="#7d807b" stroke-width="3"/>${paw('#7d807b')}`,
  runestone: (r) => `<circle r="44" fill="#8ff0e0" opacity=".28"/><circle r="33" fill="#8ff0e0" opacity=".3"/>${rock(r, 23, 29, 0.08)}<path d="M-9 -14v20M-9 -14l8 6l-8 5M6 -12v20M6 -2l7 -7M6 -2l-5 7" fill="none" stroke="#1c8f86" stroke-width="3.5" stroke-linecap="round"/>`,
  cave: (r) => `${rock(r, 47, 40, 0.1)}<path d="M-25 40V10a25 28 0 0 1 50 0v30z" fill="#15130f"/><path d="M-25 40V10a25 28 0 0 1 50 0v30" fill="none" stroke="#585c5a" stroke-width="4"/>`,
  tent: () => {
    const at = (i, q = 44) => `${n(Math.cos((i / 12) * Math.PI * 2) * q)},${n(Math.sin((i / 12) * Math.PI * 2) * q)}`;
    return `<circle cx="5" cy="7" r="44" fill="#14241a" opacity=".35"/>${Array.from({ length: 12 }, (_, i) => `<polygon points="0,0 ${at(i)} ${at(i + 1)}" fill="${i % 2 ? '#f0e2bd' : '#7a3f8c'}"/>`).join('')}<circle r="7" fill="#e5b73b" stroke="#7d5f12" stroke-width="2"/>`;
  },
  boat: () => '<path d="M-46 0C-30 -24 20 -24 46 0C20 24 -30 24 -46 0Z" transform="translate(3 5)" fill="#10303c" opacity=".4"/><path d="M-46 0C-30 -24 20 -24 46 0C20 24 -30 24 -46 0Z" fill="#6c4322"/><path d="M-37 0C-24 -16 17 -16 36 0C17 16 -24 16 -37 0Z" fill="#a9763f"/><path d="M-16 -13V13M2 -13V13M19 -10V10" stroke="#6c4322" stroke-width="6"/>',
  dock: () => `<rect x="-46" y="-15" width="96" height="36" fill="#10303c" opacity=".35"/>${Array.from({ length: 10 }, (_, i) => `<rect x="${-50 + i * 10}" y="-18" width="9" height="36" fill="${i % 2 ? '#a37a49' : '#8d6639'}"/>`).join('')}`,
  fire: (r) => `<circle r="44" fill="#ffc24d" opacity=".22"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="${n(Math.cos(i * 0.698) * 27)}" cy="${n(Math.sin(i * 0.698) * 27)}" r="7.5" fill="#7b7f7c"/>`).join('')}<path d="${blob(r, 0, 0, 18, 18, 0.3)}" fill="#e2601f"/><path d="${blob(r, 0, 0, 10, 10, 0.3)}" fill="#ffd35c"/>`,
  berries: (r) => `<path d="${blob(r, 0, 0, 36, 34, 0.16)}" fill="#2f6a38"/><path d="${blob(r, -4, -5, 25, 23, 0.2)}" fill="#478a45"/>${Array.from({ length: 11 }, () => `<circle cx="${n((r() - 0.5) * 48)}" cy="${n((r() - 0.5) * 46)}" r="4.6" fill="#c9244d" stroke="#7f1330"/>`).join('')}`,
  pond: (r) => `<path d="${blob(r, 0, 0, 47, 41, 0.09)}" fill="#c9b37c"/><path d="${blob(r, 0, 0, 41, 35, 0.08)}" fill="#347f9c"/><path d="M-22 -8c8 -9 18 -8 24 0c-6 8 -16 9 -24 0l-8 -6v12zM26 12c-7 -8 -16 -7 -21 0c5 7 14 8 21 0l7 -5v10z" fill="#f0a04b"/>`,
  mushrooms: () => [[-16, 8, 15], [14, -8, 18], [13, 22, 10]].map(([x, y, q]) => `<circle cx="${x + 2}" cy="${y + 3}" r="${q}" fill="#14241a" opacity=".3"/><circle cx="${x}" cy="${y}" r="${q}" fill="#c8402f"/><circle cx="${x - q * 0.35}" cy="${y - q * 0.3}" r="${q * 0.2}" fill="#fff"/><circle cx="${x + q * 0.35}" cy="${y}" r="${q * 0.17}" fill="#fff"/><circle cx="${x - q * 0.1}" cy="${y + q * 0.45}" r="${q * 0.17}" fill="#fff"/>`).join(''),
  yarn: () => '<circle cx="3" cy="5" r="27" fill="#14241a" opacity=".3"/><circle r="27" fill="#d2487d"/><path d="M-24 -9Q0 -24 24 -9M-27 3Q0 -12 27 3M-21 16Q0 2 23 14M-12 -24Q-20 0 -8 25M8 -25Q-4 0 10 25M19 17Q34 40 47 26" fill="none" stroke="#f29cbd" stroke-width="3.2" stroke-linecap="round"/>',
  crate: () => '<rect x="-27" y="-24" width="60" height="58" fill="#14241a" opacity=".35"/><rect x="-30" y="-30" width="60" height="58" fill="#a87a43" stroke="#654521" stroke-width="5"/><path d="M-28 -28L28 26M28 -28L-28 26" stroke="#654521" stroke-width="5"/>',
  log: () => '<rect x="-43" y="-9" width="92" height="26" rx="12" fill="#14241a" opacity=".35"/><rect x="-46" y="-14" width="92" height="27" rx="12" fill="#74512c"/><path d="M-30 -6H22M-18 4H34" stroke="#573a1c" stroke-width="3"/><ellipse cx="38" cy="-.5" rx="8" ry="12" fill="#cba46c"/>',
  cross: () => '<path d="M-28 -28L28 28M28 -28L-28 28" stroke="#b3202a" stroke-width="15" stroke-linecap="round"/>',
  paw: () => `<g transform="scale(1.8)">${paw('#5a4024')}</g>`,
};
export const OBJECTS = Object.keys(DRAW);

export function renderMap({ rows, objects = [], labels = [] }, seed) {
  const random = seeded(seed);
  const cols = rows[0].length;
  const width = cols * SQUARE;
  const height = rows.length * SQUARE;
  const each = (letters, draw) => rows.map((row, y) => [...row].map((c, x) => (letters.includes(c) ? draw(x, y) : '')).join('')).join('');
  // Squares on the border spill over the edge, so the rough outline never shows a gap there.
  const ground = (letters, colour, grow) => `<g filter="url(#rough)" fill="${colour}">${each(letters, (x, y) => {
    const side = (dx, dy) => {
      const next = rows[y + dy]?.[x + dx];
      return next === undefined ? 90 : letters.includes(next) ? 20 : grow;
    };
    const [left, top, right, bottom] = [side(-1, 0), side(0, -1), side(1, 0), side(0, 1)];
    return `<rect x="${x * SQUARE - left}" y="${y * SQUARE - top}" width="${SQUARE + left + right}" height="${SQUARE + top + bottom}" rx="16"/>`;
  })}</g>`;
  const area = `x="-100" y="-100" width="${width + 200}" height="${height + 200}" filterUnits="userSpaceOnUse"`;
  const speckle = (id, frequency, colour, strength) => `<filter id="${id}" ${area}><feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="3" seed="4"/><feColorMatrix values="0 0 0 0 ${colour} 0 0 0 0 ${colour} 0 0 0 0 ${colour} ${strength} 0 0 0 ${-strength * 0.5}"/></filter>`;
  const at = (x, y) => `${n(x * SQUARE)} ${n(y * SQUARE)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><filter id="rough" ${area}><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="38" xChannelSelector="R" yChannelSelector="G"/></filter>
${speckle('dark', '.035', 0, 0.75)}${speckle('light', '.011', 1, 0.9)}</defs>
<rect width="${width}" height="${height}" fill="#7fa257"/>
${ground('TP', '#4b6e3b', 0)}${ground('k', '#6c6259', 6)}${ground('s', '#dcc68d', 8)}${ground(',', '#bd9d68', -8)}
${ground('#', '#4d4f4f', 4)}${ground('#', '#858884', -9)}
${ground('~', '#d9cb9a', 12)}${ground('~', '#5fa9b8', 2)}${ground('~', '#347f9c', -13)}
<rect width="${width}" height="${height}" filter="url(#dark)"/><rect width="${width}" height="${height}" filter="url(#light)" opacity=".5"/>
${each('.', (x, y) => (random() < 0.45 ? `<path d="M${at(x + random(), y + random())}l-4 -11m4 11l1 -14m-1 14l7 -10" stroke="#56793a" stroke-width="2.5" fill="none" stroke-linecap="round"/>` : ''))}
${each('T', (x, y) => tree(random, (x + 0.5) * SQUARE, (y + 0.5) * SQUARE))}
${each('P', (x, y) => pine(random, (x + 0.5) * SQUARE, (y + 0.5) * SQUARE))}
${objects.map((o) => `<g transform="translate(${at(o.x, o.y)}) rotate(${o.turn ?? 0}) scale(${(o.size ?? 1) * SQUARE / 100})">${DRAW[o.type](random)}</g>`).join('\n')}
${labels.map((l) => `<text x="${n(l.x * SQUARE)}" y="${n(l.y * SQUARE)}" font-family="Georgia, serif" font-weight="bold" font-size="${(l.size ?? 1) * 36}" text-anchor="middle" fill="#fff8e4" stroke="#1b2619" stroke-width="9" stroke-linejoin="round" paint-order="stroke">${esc(l.text)}</text>`).join('\n')}
</svg>`;
}

// Turns the drawing into a PNG with the Chrome already on this computer.
export async function toPng(svg, width, height) {
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
    return await page.screenshot({ type: 'png' });
  } finally {
    await browser.close();
  }
}
