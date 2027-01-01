import { $, el, fill, post } from './ui.js';
import { chat, dayOf, drawControls, phaseTags, playersBubble, refreshChat, spoken, startChat, timeOf } from './chat.js';
import { speak, speakButton } from './speak.js';

const SIGNS = new Intl.NumberFormat('en-AU', { signDisplay: 'always' });

let state = null;
let etag = null;
let viewing = null; // a past scene number, or null for the latest

function hearts(hero) {
  return hero.hearts === 0
    ? el('strong', { className: 'knocked-out' }, 'Knocked out! A friend can help you up.')
    : el('span', {}, `${hero.hearts} of ${hero.maxHearts} hearts`);
}

// Only cats have lives, get sleepy and take naps.
const isCat = (hero) => hero.lives !== undefined;
const livesLeft = (n) => (n === 1 ? 'Last life!' : `${n} lives`);
const SLEEPY = ['Wide awake', 'A bit sleepy', 'Very sleepy', 'Yawning! The DM takes 2 off every roll until a nap'];

function livesRow(hero) {
  return el('span', { className: 'lives' },
    el('span', { 'aria-hidden': 'true' }, '🐾'.repeat(hero.lives), el('span', { className: 'gone' }, '🐾'.repeat(9 - hero.lives))),
    ` ${livesLeft(hero.lives)}`);
}

const isFood = (item) => /^food:/i.test(item);

function renderMeter() {
  const food = state.food;
  if (!food) return fill('meter');
  const carried = state.heroes.flatMap((h) => h.items).filter(isFood).length;
  const stink = Math.max(0, carried - food.stinkShield);
  const advice = stink === 0 ? 'Fresh as a daisy! No stink roll needed.'
    : stink >= 10 ? 'Too stinky to hide! Something will sniff you out.'
      : `When you travel, roll a d20. You need more than ${stink * 2}, or something sniffs you out!`;
  fill('meter',
    el('div', { className: 'food' },
      el('strong', {}, `Food Stone: ${food.delivered} of ${food.goal}`),
      el('progress', { max: food.goal, value: Math.min(food.delivered, food.goal), 'aria-label': 'Food delivered' }),
      el('span', {}, food.delivered >= food.goal ? 'Feast time!' : `Carrying ${carried}`)),
    el('div', { className: 'stink', 'data-level': stink === 0 ? 'none' : stink < 5 ? 'some' : 'lots' },
      el('strong', {}, `Stink: ${stink}`),
      carried > stink && el('span', {}, `Magic is hiding ${carried - stink}`),
      el('span', {}, advice)));
}

const narrate = (...lines) => lines.filter(Boolean).map((text) => ({ speaker: 'Narrator', text }));

// Hearts, lives and sleepiness, always in sight.
function renderParty() {
  fill('party', ...state.heroes.map((h) => el('div', { className: 'vital', colour: h.colour, 'data-hero': h.id, 'data-sleepy': h.sleepy ?? 0 },
    el('strong', { className: 'hero-name' }, h.name), hearts(h), isCat(h) && livesRow(h), isCat(h) && el('span', {}, SLEEPY[h.sleepy]))));
}

function renderTags() {
  fill('tags', el('span', { className: 'tag' }, viewing ? 'Looking back' : 'Happening now'), ...(viewing ? [] : phaseTags()));
}

function renderScene() {
  const latest = state.scenes.length;
  const scene = state.scenes[(viewing ?? latest) - 1];
  const { changes } = scene;
  const picker = el('select', { id: 'scene-picker', onchange: (e) => { viewing = Number(e.target.value) === state.scenes.length ? null : Number(e.target.value); render(); } },
    ...state.scenes.map((s) => el('option', { value: String(s.number), selected: s.number === scene.number }, `${s.number}. ${s.title}`)));
  fill('scene',
    el('div', { className: 'scene-bar' },
      el('label', { htmlFor: 'scene-picker' }, 'Scene'), picker,
      viewing && el('button', { type: 'button', onclick: () => { viewing = null; render(); } }, 'Back to now')),
    scene.number === 1 && el('p', { className: 'overview' }, state.campaign.overview),
    el('div', { className: 'title-line' }, el('h2', {}, scene.title), speakButton([...narrate(`${scene.title}.`), ...scene.blocks], 'Read the whole scene aloud')),
    ...scene.blocks.map((b) => el('div', { className: 'with-speaker' }, b.speaker === 'Narrator'
      ? el('p', { className: 'narration' }, b.text)
      : el('blockquote', {}, el('cite', {}, b.speaker), el('p', {}, b.text)), speakButton([b]))),
    changes.length > 0 && el('section', { className: 'changes' },
      el('div', { className: 'title-line' }, el('h3', {}, 'Already done for you'), speakButton(narrate(...changes.map((c) => `${c}.`)))),
      el('ul', {}, ...changes.map((c) => el('li', {}, c)))),
    !viewing && el('section', { className: 'ideas' },
      el('div', { className: 'title-line' }, el('h3', {}, 'What do you do?'), speakButton(narrate('What do you do?', ...scene.ideas.map((i) => `${i}?`), 'Or anything you can think of!'))),
      el('ul', {}, ...scene.ideas.map((i) => el('li', {}, i)), el('li', { className: 'anything' }, 'or anything you can think of!'))),
    scene.hairball && el('p', { className: 'hairball' },
      el('strong', {}, 'Hack! Hack! HAIRBALL! '),
      `${state.heroes.find((h) => h.id === scene.hairball)?.name ?? 'Somebody'} coughed one up. Eww! Something strange might happen...`));
}

function renderMaps() {
  const maps = state.maps ?? [];
  fill('view-maps', ...(maps.length ? maps.map((m) => {
    if (m.explored === false) return el('figure', {}, el('h2', {}, m.title), el('p', {}, 'Nobody has explored here yet.'));
    const src = `/maps/${m.id}.png?v=${m.version}`;
    return el('figure', {},
      el('figcaption', {}, el('h2', {}, m.title), el('a', { className: 'button', href: src, download: `${m.id}.png` }, 'Download for Tableslayer')),
      el('img', { src, alt: `Map: ${m.title}` }));
  }) : [el('p', {}, 'No maps yet. Ask the DM to draw one.')]));
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, props, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

// One side of a jigsaw piece from a to b. sign: 0 flat, 1 a knob to the left of travel, -1 a hole.
function jigsawSide([ax, ay], [bx, by], sign) {
  if (!sign) return `L${bx} ${by}`;
  const at = (along, out) => `${ax + (bx - ax) * along + (by - ay) * out * sign} ${ay + (by - ay) * along - (bx - ax) * out * sign}`;
  return `L${at(0.4, 0)}C${at(0.46, 0.06)} ${at(0.32, 0.2)} ${at(0.5, 0.2)}C${at(0.68, 0.2)} ${at(0.54, 0.06)} ${at(0.6, 0)}L${bx} ${by}`;
}

function jigsaw(p) {
  const slot = 1.45;
  // As many across as makes the pieces biggest on an A4 page, where the drawing gets about 180 by 215 mm.
  const size = (across) => Math.min(180 / across, 215 / Math.ceil(p.order.length / across));
  const perRow = [3, 4, 5].reduce((best, n) => (size(n) > size(best) ? n : best));
  const pieces = p.order.map((piece, place) => {
    const c = piece % p.cols;
    const r = Math.floor(piece / p.cols);
    // Neighbours share one number with opposite signs, which is why the pieces fit.
    const top = r ? -p.down[r - 1][c] : 0;
    const right = c < p.cols - 1 ? p.across[r][c] : 0;
    const bottom = r < p.rows - 1 ? p.down[r][c] : 0;
    const left = c ? -p.across[r][c - 1] : 0;
    const d = `M0 0${jigsawSide([0, 0], [1, 0], top)}${jigsawSide([1, 0], [1, 1], right)}${jigsawSide([1, 1], [0, 1], bottom)}${jigsawSide([0, 1], [0, 0], left)}Z`;
    const id = `cut-${p.id}-${piece}`;
    return svg('g', { class: 'piece', 'data-piece': piece, transform: `translate(${(place % perRow) * slot + 0.225} ${Math.floor(place / perRow) * slot + 0.225})` },
      svg('clipPath', { id }, svg('path', { d })),
      svg('g', { 'clip-path': `url(#${id})` }, svg('image', { href: `/puzzles/${p.id}.png?v=${p.version}`, x: -c, y: -r, width: p.cols, height: p.rows, preserveAspectRatio: 'none' })),
      svg('path', { d, fill: 'none', stroke: '#1b2629', 'stroke-width': 0.012 }));
  });
  return svg('svg', { class: 'jigsaw', role: 'img', 'aria-label': 'Mixed-up jigsaw pieces to cut out', viewBox: `0 0 ${perRow * slot} ${Math.ceil(pieces.length / perRow) * slot}` }, ...pieces);
}

const PUZZLES = {
  wordsearch: (p) => [
    el('table', { className: 'grid' }, el('tbody', {}, ...p.grid.map((row) => el('tr', {}, ...[...row].map((c) => el('td', {}, c)))))),
    el('ul', { className: 'words' }, ...p.words.map((w) => el('li', {}, w))),
    p.secretClue && el('p', { className: 'secret-clue' }, el('strong', {}, 'One more word is hiding! '), p.secretClue, speakButton(narrate('One more word is hiding!', p.secretClue))),
  ],
  tiles: (p) => [
    el('ol', { className: 'tiles' }, ...p.words.map((w) => el('li', {},
      el('div', { className: 'with-speaker' }, el('p', {}, w.clue), speakButton(narrate(w.clue))),
      el('div', { className: 'row' }, ...[...w.letters].map((c) => el('span', { className: 'tile' }, c))),
      el('div', { className: 'row' }, ...[...w.letters].map(() => el('span', { className: 'slot' })))))),
    el('p', { className: 'hint' }, 'Cut out the tiles and slide them into the boxes, or just write the letters in.'),
  ],
  jigsaw: (p) => [jigsaw(p), el('p', { className: 'hint' }, 'Cut out the pieces and put the picture together.')],
  code: (p) => [
    el('div', { className: 'with-speaker' }, el('p', {}, el('strong', {}, 'Clue: '), p.clue), speakButton(narrate(p.clue))),
    el('div', { className: 'code' }, ...p.words.map((word) => el('div', { className: 'code-word' },
      ...word.map((n) => el('span', { className: 'code-letter' }, pawPrint(n), el('span', { className: 'slot' }, p.given[n] ?? '')))))),
    el('h3', {}, 'Your code book'),
    el('div', { className: 'code book' }, ...p.used.map((n) => el('span', { className: 'code-letter' }, pawPrint(n), el('span', { className: 'slot' }, p.given[n] ?? '')))),
    el('p', { className: 'hint' }, 'Each paw print is always the same letter. Look closely at which toes are filled in. When you work one out, write it everywhere it appears.'),
  ],
  logic: (p) => [
    el('div', { className: 'with-speaker' }, el('p', { className: 'question' }, p.question), speakButton(narrate(p.question))),
    el('ol', {}, ...p.clues.map((c) => el('li', {}, c, speakButton(narrate(c))))),
    logicGrid(p.groups),
    el('p', { className: 'hint' }, 'Put a cross where two things cannot go together, and a tick where they must. A tick means everything else in that row and column of the box gets a cross.'),
    el('table', { className: 'logic-answer' },
      el('thead', {}, el('tr', {}, ...p.groups.map((g) => el('th', {}, g.name)))),
      el('tbody', {}, ...p.groups[0].items.map((item) => el('tr', {}, el('th', {}, item), ...p.groups.slice(1).map(() => el('td', {})))))),
  ],
};

// Five parts, each filled in or not, so every number from 1 to 31 is a different paw print.
function pawPrint(n) {
  const fill = (bit) => (n & (1 << bit) ? '#1b2629' : '#fff');
  const parts = [[14, 42, 9, 11], [36, 20, 10, 13], [64, 20, 10, 13], [86, 42, 9, 11], [50, 70, 27, 22]];
  return svg('svg', { class: 'paw', viewBox: '0 0 100 100', 'data-print': n, 'aria-hidden': 'true' },
    ...parts.map(([cx, cy, rx, ry], bit) => svg('ellipse', { cx, cy, rx, ry, fill: fill(bit), stroke: '#1b2629', 'stroke-width': 5 })));
}

// The usual stepped grid: the first group down the side, then the others from last to second.
function logicGrid(groups) {
  const across = groups.slice(1);
  const down = [groups[0], ...groups.slice(2).reverse()];
  return el('table', { className: 'logic' },
    el('thead', {}, el('tr', {}, el('td', {}), ...across.flatMap((g) => g.items.map((i, n) => el('th', { className: n ? '' : 'edge' }, el('span', {}, i)))))),
    ...down.map((side, step) => el('tbody', {}, ...side.items.map((item) => el('tr', {}, el('th', {}, item),
      ...across.slice(0, across.length - step).flatMap((g) => g.items.map((_, n) => el('td', { className: n ? 'box' : 'box edge' }))))))));
}

function renderPuzzles() {
  const puzzles = state.puzzles ?? [];
  fill('view-puzzles', ...(puzzles.length ? puzzles.map((p) => {
    const card = el('article', { className: 'puzzle', 'data-puzzle': p.id },
      el('h2', {}, p.title),
      el('button', { type: 'button', className: 'print', onclick: () => printOne(card) }, 'Print this puzzle'),
      el('div', { className: 'with-speaker' }, el('p', {}, p.intro), speakButton(narrate(p.intro))),
      ...PUZZLES[p.type](p));
    return card;
  }) : [el('p', {}, 'No puzzles yet. They turn up during the story.')]));
}

function printOne(card) {
  card.classList.add('printing');
  document.body.classList.add('print-one');
  print();
}
addEventListener('afterprint', () => {
  document.body.classList.remove('print-one');
  document.querySelector('.printing')?.classList.remove('printing');
});

function renderHeroes() {
  fill('view-heroes',
    el('button', { type: 'button', className: 'print', onclick: () => print() }, 'Print the sheets'),
    ...state.heroes.map((h) => el('article', { className: 'sheet', colour: h.colour },
      el('h2', { className: 'hero-name' }, h.name),
      el('p', { className: 'who' }, `${h.kind}, ${h.role}`),
      el('p', {}, h.about),
      el('p', { className: 'vitals' }, hearts(h), el('span', {}, `Armour ${h.armour}`), isCat(h) && livesRow(h), isCat(h) && el('span', {}, SLEEPY[h.sleepy])),
      el('h3', {}, 'Abilities'),
      el('p', { className: 'hint' }, 'Roll a d20 and add this number.'),
      el('dl', { className: 'abilities' }, ...Object.entries(h.abilities).map(([name, bonus]) => el('div', {}, el('dt', {}, name), el('dd', {}, SIGNS.format(bonus))))),
      el('h3', {}, 'Special moves'),
      ...h.moves.map((m) => el('div', { className: 'move' }, el('h4', {}, m.name), el('p', {}, m.what), el('p', { className: 'dice' }, m.roll))),
      el('h3', {}, 'Items'),
      el('ul', { className: 'bag' }, ...(h.items.length ? h.items.map((i) => el('li', {}, i)) : [el('li', {}, 'Nothing yet')])))));
}

// Every time somebody was part of things: in a scene, in the chat, or talked about by either side.
// Each entry has what the players said, if anything, then what was said back.
function timeline(who) {
  const about = (words) => words.toLowerCase().includes(who.name.toLowerCase());
  // Their own words, and the telling just before and after, which is usually about them.
  const theirs = (parts) => parts.filter((p, i) => p.speaker === who.name
    || (p.speaker === 'Narrator' && (about(p.text) || parts[i - 1]?.speaker === who.name || parts[i + 1]?.speaker === who.name)));
  const heroesIn = (m) => (m.who.length ? m.who : state.heroes.filter((h) => m.text.toLowerCase().includes(h.name.toLowerCase())).map((h) => h.id));
  const withNames = (ids) => (ids.length ? ids.map((id) => state.heroes.find((h) => h.id === id)?.name ?? id).join(' and ') : 'everyone');
  const entries = [];
  const sceneEntry = (s) => {
    const parts = theirs(s.blocks);
    if (parts.length) entries.push({ at: s.at, place: s.title, parts });
  };
  const shownInChat = new Set(chat.messages.filter((m) => m.scene).map((m) => m.scene));
  (state.scenes ?? []).filter((s) => !shownInChat.has(s.number)).forEach(sceneEntry);
  let asked = null;
  let open = null;
  for (const m of chat.messages) {
    if (m.from === 'players') {
      asked = m;
      open = null;
      if (about(m.text)) entries.push(open = { at: m.at, withWho: withNames(heroesIn(m)), players: m, parts: [] });
    } else if (m.scene) {
      const scene = state.scenes?.[m.scene - 1];
      if (scene) sceneEntry({ ...scene, at: m.at });
    } else if (m.from === 'dm') {
      const parts = theirs(m.parts);
      if (!parts.length) continue;
      if (open) open.parts.push(...parts);
      else entries.push(open = { at: m.at, withWho: asked && withNames(heroesIn(asked)), players: asked, parts: [...parts] });
    }
  }
  return entries;
}

const openTimelines = new Set();

function renderCharacters() {
  const redrawn = (state.characters ?? []).map((c) => {
    const narrator = c.id === 'narrator';
    const picker = el('select', { 'aria-label': `Voice for ${c.name}`, onchange: async (e) => {
      const answer = await post('/api/voice', { id: c.id, voice: e.target.value });
      if (answer.ok) speak([{ speaker: c.name, text: 'Hello!' }]);
      await poll();
    } }, ...state.voices.map((v) => el('option', { value: v.id, selected: v.id === c.voice }, v.name)));
    const entries = narrator ? [] : timeline(c);
    const fold = !narrator && el('details', { open: openTimelines.has(c.id), ontoggle: (e) => openTimelines[e.target.open ? 'add' : 'delete'](c.id) },
      el('summary', {}, `Everything that happened with ${c.name} (${entries.length})`),
      el('ol', { className: 'timeline' }, ...entries.map((entry) => el('li', {},
        el('p', { className: 'when' }, [entry.at ? `${dayOf(entry.at)}, ${timeOf(entry.at)}` : 'At the beginning', entry.place && `Scene: ${entry.place}`, entry.withWho && `With ${entry.withWho}`].filter(Boolean).join(' · ')),
        entry.players && playersBubble(entry.players),
        ...entry.parts.map((p) => el('div', { className: 'with-speaker' },
          p.speaker === 'Narrator' ? el('p', {}, p.text) : el('blockquote', {}, el('cite', {}, p.speaker), el('p', {}, p.text)),
          speakButton(spoken([p]))))))));
    return el('article', { className: 'character', 'data-character': c.id },
      el('div', { className: 'title-line' }, el('h2', {}, c.name), speakButton(narrate(c.about || `You have met ${c.name}.`, ...c.knows), `Read about ${c.name}`)),
      (c.about || !c.knows.length) && el('p', {}, c.about || 'You have met, but you do not know much yet.'),
      c.knows.length > 0 && el('div', {}, el('h3', {}, 'What we know'), el('ul', {}, ...c.knows.map((k) => el('li', {}, k)))),
      el('label', { className: 'voice' }, 'Voice', picker),
      fold);
  });
  fill('view-characters', ...redrawn);
}

function render() {
  if (!state.campaign) {
    $('campaign-title').textContent = state.planning ? 'A new campaign' : 'Story Table';
    fill('scene', el('h2', {}, state.planning ? 'Planning a new story' : 'No story yet'), el('p', {}, state.planning ? 'Tell the DM your ideas in the chat. Your story will appear here when it is ready.' : 'Start a new campaign with the button. It will appear here.'));
    fill('tags');
    fill('party');
    fill('meter');
    renderCharacters();
    fill('view-maps', el('p', {}, 'Maps will appear here.'));
    fill('view-puzzles', el('p', {}, 'Puzzles will appear here.'));
    fill('view-heroes', el('p', {}, 'Your heroes will appear here.'));
    return;
  }
  $('campaign-title').textContent = state.campaign.title;
  renderScene();
  renderTags();
  renderParty();
  renderMeter();
  renderMaps();
  renderPuzzles();
  renderHeroes();
  renderCharacters();
}

async function poll() {
  try {
    const res = await fetch('/api/state', { headers: etag ? { 'If-None-Match': etag } : {} });
    if (res.status !== 304) {
      if (!res.ok) throw new Error('bad state');
      const next = await res.json();
      etag = res.headers.get('ETag');
      const moved = next.scenes?.length !== state?.scenes?.length || next.campaign?.slug !== state?.campaign?.slug;
      const names = (s) => JSON.stringify(s?.heroes?.map((h) => [h.id, h.name, h.colour]));
      const otherHeroes = names(state) !== names(next);
      state = next;
      if (moved) viewing = null;
      render();
      if (otherHeroes) refreshChat();
      drawControls();
    }
    $('offline').hidden = true;
  } catch {
    $('offline').hidden = false;
  }
}

for (const button of document.querySelectorAll('nav button')) {
  button.addEventListener('click', () => {
    for (const b of document.querySelectorAll('nav button')) {
      b.setAttribute('aria-pressed', String(b === button));
      $(`view-${b.dataset.view}`).hidden = b !== button;
    }
  });
}

async function keepPolling() {
  await poll();
  setTimeout(keepPolling, 1500);
}
await keepPolling();
startChat(() => state, () => {
  if (!state) return;
  if (state.campaign) renderTags();
  renderCharacters();
});
