import { ask } from './ui.js';

const $ = (id) => document.getElementById(id);
const EDGE = 26;
const columnName = (x) => (x >= 26 ? String.fromCharCode(64 + Math.floor(x / 26)) : '') + String.fromCharCode(65 + (x % 26));

const cat = (fur, ring) => `<circle cx="50" cy="50" r="39" fill="${ring}" stroke="#fff" stroke-width="4"/><path d="M25 50L24 20L42 31Q50 28 58 31L76 20L75 50Q74 74 50 74Q26 74 25 50Z" fill="${fur}" stroke="#1b2629" stroke-width="2.5" stroke-linejoin="round"/><path d="M30 37L29 28L37 33ZM70 37L71 28L63 33Z" fill="#f2a9a0"/><ellipse cx="39" cy="49" rx="5" ry="6" fill="#d9ec6b"/><ellipse cx="61" cy="49" rx="5" ry="6" fill="#d9ec6b"/><ellipse cx="39" cy="49" rx="1.8" ry="5" fill="#111"/><ellipse cx="61" cy="49" rx="1.8" ry="5" fill="#111"/><path d="M46 58H54L50 62ZM50 62Q46 68 41 65M50 62Q54 68 59 65M33 59L18 56M33 63L19 66M67 59L82 56M67 63L81 66" fill="#e58a84" stroke="#1b2629" stroke-width="1.8" stroke-linecap="round"/>`;
const danger = (inner) => `<circle cx="50" cy="50" r="39" fill="#3a1717" stroke="#ff6a4d" stroke-width="5"/>${inner}`;
const ART = {
  cat: danger(cat('#5b5f66', '#3a1717').replace(/<circle[^>]*>/, '')),
  dog: danger('<path d="M30 32Q50 22 70 32L72 56Q66 76 50 76Q34 76 28 56Z" fill="#a8743f" stroke="#1b1208" stroke-width="2.5"/><path d="M31 31Q16 34 20 60Q29 62 33 44ZM69 31Q84 34 80 60Q71 62 67 44Z" fill="#6e4722" stroke="#1b1208" stroke-width="2.5"/><circle cx="41" cy="46" r="4" fill="#111"/><circle cx="59" cy="46" r="4" fill="#111"/><ellipse cx="50" cy="57" rx="7" ry="5" fill="#111"/><path d="M40 65Q50 72 60 65" fill="none" stroke="#111" stroke-width="2.5"/>'),
  human: danger('<path d="M26 78Q28 58 50 58Q72 58 74 78Z" fill="#3f7c9c"/><circle cx="50" cy="42" r="17" fill="#e5b48c"/><path d="M32 41Q31 21 50 22Q69 21 68 41Q60 30 50 32Q40 30 32 41Z" fill="#5a3520"/><circle cx="44" cy="43" r="2.5" fill="#111"/><circle cx="56" cy="43" r="2.5" fill="#111"/><path d="M44 51Q50 55 56 51" fill="none" stroke="#111" stroke-width="2"/>'),
  bird: danger('<ellipse cx="50" cy="54" rx="21" ry="19" fill="#e9eef0"/><path d="M30 52Q14 40 18 62Q26 68 36 62ZM70 52Q86 40 82 62Q74 68 64 62Z" fill="#9fb0b8"/><circle cx="43" cy="46" r="3.5" fill="#111"/><circle cx="57" cy="46" r="3.5" fill="#111"/><path d="M44 54H56L50 65Z" fill="#f2a33c"/>'),
  mystery: danger('<text x="50" y="68" text-anchor="middle" font-size="52" font-weight="bold" font-family="Georgia, serif" fill="#ffd9c9">?</text>'),
};

let table = null;
let etag = null;
let chosen = null;
let dragging = null;
let sq = 40;

function say(words) {
  $('say').textContent = words;
  clearTimeout(say.timer);
  say.timer = setTimeout(() => { $('say').textContent = ''; }, 4000);
}

// Fill a big screen. On a phone keep squares big enough for a finger, and scroll instead.
function fit() {
  if (!table?.map) return;
  const { cols, rows } = table.map;
  sq = Math.min((innerWidth - 2 * EDGE) / cols, (innerHeight - 2 * EDGE) / rows);
  if (Math.min(innerWidth, innerHeight) < 600) sq = Math.max(sq, 42);
  const board = $('board').style;
  board.setProperty('--sq', `${sq}px`);
  board.setProperty('--cols', cols);
  board.setProperty('--rows', rows);
}

function drawNames() {
  const { cols, rows } = table.map;
  const name = (kind, text, side, i) => {
    const span = document.createElement('span');
    span.className = kind;
    span.textContent = text;
    span.style[side] = `calc(var(--edge) + ${i} * var(--sq))`;
    return span;
  };
  // On all four sides, for people sitting around the table.
  $('names').replaceChildren(...['', ' far'].flatMap((side) => [
    ...Array.from({ length: cols }, (_, i) => name(`column${side}`, columnName(i), 'left', i)),
    ...Array.from({ length: rows }, (_, i) => name(`row${side}`, i + 1, 'top', i))]));
}

// Cats sharing a square stand a little apart.
function offsets(all) {
  const count = {};
  return all.map((t) => {
    const key = `${t.x},${t.y}`;
    const sharing = all.filter((o) => `${o.x},${o.y}` === key).length;
    const place = (count[key] = (count[key] ?? -1) + 1);
    return sharing === 1 ? 0 : (place - (sharing - 1) / 2) * 0.42;
  });
}

function token(kind, t, art) {
  const key = `${kind}-${t.id}`;
  let node = document.querySelector(`[data-token="${key}"]`);
  if (!node) {
    node = document.createElement(kind === 'hero' ? 'button' : 'div');
    node.className = `token ${kind}`;
    node.dataset.token = key;
    node.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${art}</svg>`; // fixed drawings only
    node.append(document.createElement('span'));
    if (kind === 'hero') {
      node.type = 'button';
      node.addEventListener('pointerdown', (e) => pickUp(e, t.id));
      node.addEventListener('click', (e) => { if (e.detail === 0) choose(t.id); }); // keyboard
    }
    $('tokens').append(node);
  }
  node.lastChild.textContent = t.name;
  node.dataset.square = `${columnName(t.x)}${t.y + 1}`;
  return node;
}

function place(node, x, y) {
  node.style.setProperty('--x', x);
  node.style.setProperty('--y', y);
}

// Walk along the path instead of gliding through the trees.
function walk(node, hero, offset) {
  const from = node.dataset.at;
  const to = `${hero.x},${hero.y}`;
  node.dataset.at = to;
  place(node, hero.x + offset, hero.y);
  if (!from || from === to || !hero.path || String(hero.path[0]) !== from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  node.animate(hero.path.map(([x, y]) => ({ translate: `${x * sq}px ${y * sq}px` })), { duration: Math.min(1800, hero.path.length * 130) });
}

function draw(before) {
  $('empty').hidden = Boolean(table.map);
  $('board').hidden = !table.map;
  if (!table.map) return;
  const fresh = before?.map?.id !== table.map.id;
  if (fresh) $('tokens').replaceChildren();
  fit();
  if (fresh) drawNames();
  const src = `/maps/${table.map.id}.png?v=${table.map.version}`;
  if ($('picture').getAttribute('src') !== src) {
    // Load first, so the old picture stays up instead of flashing.
    const next = new Image();
    next.onload = () => { if (src.endsWith(`?v=${table.map?.version}`)) $('picture').src = src; };
    next.src = src;
  }
  $('picture').alt = table.map.title;
  const shift = offsets([...table.heroes, ...table.creatures]);
  table.heroes.forEach((h, i) => {
    const fur = `color-mix(in srgb, ${h.colour} 55%, #f3dfc0)`;
    const node = token('hero', h, cat(fur, h.colour));
    if (dragging?.id !== h.id) walk(node, h, shift[i]);
  });
  table.creatures.forEach((c, i) => place(token('creature', c, ART[c.type]), c.x + shift[table.heroes.length + i], c.y));
  const here = new Set([...table.heroes.map((h) => `hero-${h.id}`), ...table.creatures.map((c) => `creature-${c.id}`)]);
  for (const node of document.querySelectorAll('.token')) if (!here.has(node.dataset.token)) node.remove();
  drawFloor();
  const words = news(before, fresh);
  if (words) say(words);
  if (fresh && table.heroes.length) document.querySelector('.hero').scrollIntoView({ block: 'center', inline: 'center' });
}

const BOX = {
  open: '<rect x="16" y="22" width="68" height="60" rx="3" fill="#8a6234" stroke="#4c3317" stroke-width="3"/><rect x="25" y="31" width="50" height="42" fill="#5d3f1e"/><path d="M16 22L5 8H42L48 22ZM84 22L95 8H58L52 22ZM16 82L5 95H95L84 82Z" fill="#c99a5b" stroke="#4c3317" stroke-width="3" stroke-linejoin="round"/>',
  squashed: '<path d="M10 40L36 30L62 37L92 29L86 68L58 74L34 68L8 76Z" fill="#b98a4e" stroke="#4c3317" stroke-width="3" stroke-linejoin="round"/><path d="M36 30L34 68M62 37L58 74M14 58L88 50" stroke="#4c3317" stroke-width="2.5" fill="none"/>',
};
const HAIRBALL = '<path d="M22 58Q16 38 36 34Q48 20 64 33Q84 38 79 58Q78 76 52 77Q28 78 22 58Z" fill="#7a6a4c" stroke="#3c3220" stroke-width="3"/><path d="M30 55Q45 38 66 46M35 66Q55 54 73 60M42 38Q50 55 44 72M60 36Q70 52 60 72M20 44L10 36M80 44L92 38M30 72L22 84M70 73L80 84" fill="none" stroke="#3c3220" stroke-width="2.5" stroke-linecap="round"/>';

// Flat things on the floor: boxes and hairballs. Drawn afresh each time, as there are only a few.
function drawFloor() {
  const thing = (kind, art, { x, y }) => {
    const node = document.createElement('div');
    node.className = `floor ${kind}`;
    node.dataset.square = `${columnName(x)}${y + 1}`;
    node.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${art}</svg>`; // fixed drawings only
    place(node, x, y);
    return node;
  };
  const { boxes, hairball } = table;
  $('floor').replaceChildren(
    ...boxes.map((b) => thing(b.squashed ? 'squashed box' : 'box', b.squashed ? BOX.squashed : BOX.open, b)),
    ...(hairball && hairball.x !== undefined ? [thing('hairball', HAIRBALL, hairball)] : []));
}

// What to shout about, if anything.
function news(before, fresh) {
  const name = (at) => table.heroes.find(at)?.name ?? 'Somebody';
  const { hairball } = table;
  if (hairball && before && before.hairball?.scene !== hairball.scene) return `Hack! Hack! HAIRBALL! ${name((h) => h.id === hairball.hero)} coughed one up!`;
  if (fresh) return null;
  const seen = new Set(before.creatures.map((c) => c.id));
  const arrived = table.creatures.find((c) => !seen.has(c.id));
  if (arrived) return `Look out! ${arrived.name}!`;
  const sat = table.boxes.find((b) => b.squashed && before.boxes.some((o) => o.x === b.x && o.y === b.y && !o.squashed));
  return sat ? `If I fits, I sits! ${name((h) => h.x === sat.x && h.y === sat.y)} has full hearts again.` : null;
}

function choose(id) {
  chosen = id;
  for (const node of document.querySelectorAll('.hero')) node.classList.toggle('chosen', node.dataset.token === `hero-${id}`);
  const hero = table.heroes.find((h) => h.id === id);
  if (hero) say(`${hero.name}: tap where to go`);
}

function squareAt(e) {
  const box = $('squares').getBoundingClientRect();
  return { x: Math.floor((e.clientX - box.left) / sq), y: Math.floor((e.clientY - box.top) / sq) };
}

async function move(id, { x, y }) {
  const hero = table.heroes.find((h) => h.id === id);
  if (!hero || (hero.x === x && hero.y === y)) return;
  try {
    const res = await ask('/api/move', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ map: table.map.id, hero: id, x, y }) });
    const answer = await res.json();
    if (!res.ok) say(answer.error);
  } catch {
    say('Lost touch with the story computer. Trying again.');
  }
  await poll();
}

// Drag a cat, or tap it and then tap a square.
function pickUp(e, id) {
  const node = e.currentTarget;
  const start = [e.clientX, e.clientY];
  const back = [node.style.getPropertyValue('--x'), node.style.getPropertyValue('--y')];
  dragging = { id, moved: false };
  node.setPointerCapture(e.pointerId);
  const drag = (m) => {
    if (!dragging.moved && Math.hypot(m.clientX - start[0], m.clientY - start[1]) < 8) return;
    dragging.moved = true;
    node.classList.add('dragging');
    const box = $('squares').getBoundingClientRect();
    place(node, (m.clientX - box.left) / sq - 0.5, (m.clientY - box.top) / sq - 0.5);
  };
  const drop = async (up) => {
    node.removeEventListener('pointermove', drag);
    node.removeEventListener('pointerup', drop);
    node.removeEventListener('pointercancel', drop);
    node.classList.remove('dragging');
    const { moved } = dragging;
    dragging = null;
    if (moved) place(node, ...back);
    if (up.type === 'pointercancel') return;
    if (moved) await move(id, squareAt(up));
    else choose(id);
  };
  node.addEventListener('pointermove', drag);
  node.addEventListener('pointerup', drop);
  node.addEventListener('pointercancel', drop);
}

$('squares').addEventListener('click', async (e) => {
  if (!chosen) return;
  const id = chosen;
  choose(null);
  await move(id, squareAt(e));
});

async function poll() {
  try {
    const res = await ask('/api/table', { headers: etag ? { 'If-None-Match': etag } : {} });
    if (res.status === 304) return;
    if (!res.ok) throw new Error('bad answer');
    const before = table;
    table = await res.json();
    etag = res.headers.get('ETag');
    draw(before);
  } catch {
    say('Lost touch with the story computer. Trying again.');
  }
}

addEventListener('resize', fit);
$('full').addEventListener('click', () => document.documentElement.requestFullscreen());
async function keepPolling() {
  if (!dragging) await poll();
  setTimeout(keepPolling, 1000);
}
keepPolling();
