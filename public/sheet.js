// A character's sheet, the same on the home screen and inside a campaign.
import { el } from './ui.js';

const SIGNS = new Intl.NumberFormat('en-AU', { signDisplay: 'always' });
const DAY = new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
export const dayOf = (at) => DAY.format(new Date(at));

// Only cats have lives, get sleepy and take naps.
export const isCat = (hero) => hero.lives !== undefined;
const livesLeft = (n) => (n === 0 ? 'No lives left' : n === 1 ? 'Last life!' : `${n} lives`);
export const SLEEPY = ['Wide awake', 'A bit sleepy', 'Very sleepy', 'Yawning! The DM takes 2 off every roll until a nap'];

// On the home screen there are no hearts to count, only how many they can have.
export function hearts(hero) {
  if (hero.hearts === undefined) return el('span', {}, `${hero.maxHearts} hearts`);
  return hero.hearts === 0
    ? el('strong', { className: 'knocked-out' }, 'Knocked out! A friend can help you up.')
    : el('span', {}, `${hero.hearts} of ${hero.maxHearts} hearts`);
}

export function livesRow(hero) {
  return el('span', { className: 'lives' },
    el('span', { 'aria-hidden': 'true' }, '🐾'.repeat(hero.lives), el('span', { className: 'gone' }, '🐾'.repeat(9 - hero.lives))),
    ` ${livesLeft(hero.lives)}`);
}

// Redrawing should not fold up a diary someone is reading.
const openDiaries = new Set();

// extra: anything to go under the name.
export function sheet(h, ...extra) {
  return el('article', { className: 'sheet', colour: h.colour, 'data-sheet': h.id },
    el('h2', { className: 'hero-name' }, h.name),
    el('p', { className: 'who' }, `${h.kind}, ${h.role}`),
    ...extra,
    el('p', {}, h.about),
    el('p', { className: 'vitals' }, hearts(h), el('span', {}, `Armour ${h.armour}`), isCat(h) && livesRow(h), isCat(h) && h.sleepy !== undefined && el('span', {}, SLEEPY[h.sleepy])),
    el('h3', {}, 'Abilities'),
    el('p', { className: 'hint' }, 'Roll a d20 and add this number.'),
    el('dl', { className: 'abilities' }, ...Object.entries(h.abilities).map(([name, bonus]) => el('div', {}, el('dt', {}, name), el('dd', {}, SIGNS.format(bonus))))),
    el('h3', {}, 'Special moves'),
    el('div', { className: 'moves' }, ...h.moves.map((m) => el('div', { className: 'move' }, el('h4', {}, m.name), el('p', {}, m.what), el('p', { className: 'dice' }, m.roll)))),
    el('h3', {}, 'Items and treasures'),
    el('ul', { className: 'bag' }, ...(h.items.length ? h.items.map((i) => el('li', {}, i)) : [el('li', {}, 'Nothing yet')])),
    el('details', { className: 'diary', open: openDiaries.has(h.id), ontoggle: (e) => openDiaries[e.target.open ? 'add' : 'delete'](h.id) },
      el('summary', {}, `Diary (${h.diary.length})`),
      h.diary.length ? el('ol', {}, ...h.diary.map((d) => el('li', {}, el('span', { className: 'when' }, `${dayOf(d.at)}, ${d.campaign}`), el('p', {}, d.text)))) : el('p', {}, 'No adventures written down yet.')));
}
