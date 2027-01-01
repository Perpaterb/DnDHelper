const DICE = [20, 12, 10, 8, 6, 4, 100];
const SIGNS = new Intl.NumberFormat('en-AU', { signDisplay: 'always' });
const $ = (id) => document.getElementById(id);

// Builds elements with text, never HTML, so story and player text cannot inject markup.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'colour') node.style.setProperty('--hero', value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...shown(children));
  return node;
}
// Lets callers write `condition && element`.
const shown = (children) => children.filter((c) => c !== null && c !== undefined && c !== false && c !== '');
const fill = (id, ...children) => $(id).replaceChildren(...shown(children));

let state = null;
let etag = null;
let viewing = null; // a past scene number, or null for the latest
let sending = false;
let message = '';

// Draft: kept in this browser until the turn is sent.
const draftKey = () => `draft:${state.campaign.slug}:${state.scenes.length}`;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

function loadDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey()));
    if (saved) return saved;
  } catch { /* unreadable draft, start again */ }
  return { submissionId: newId(), note: '', heroes: {} };
}
let draft = null;
const saveDraft = () => localStorage.setItem(draftKey(), JSON.stringify(draft));
const heroDraft = (id) => (draft.heroes[id] ??= { did: '', rolls: [] });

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

const lostLifeLines = (lost) => lost.map(({ id, lives, food }) => {
  const name = state.heroes.find((h) => h.id === id)?.name ?? id;
  return `${name} lost a life and popped up somewhere safe with full hearts. ${livesLeft(lives)}${lives === 1 ? '' : ' left.'}${food ? ` Dropped ${food} food.` : ''}`;
});

const isFood = (item) => /^food:/i.test(item);

// Counts the sacks as they are in the turn being typed, so the meter moves straight away.
function renderMeter() {
  const food = state.food;
  if (!food) return fill('meter');
  const typing = !viewing && !state.scenes.at(-1).turn;
  const carried = state.heroes.flatMap((h) => (typing && draft?.heroes[h.id]?.items) || h.items).filter(isFood).length;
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

function changeLines(scene) {
  const lines = [...heroChanges(scene), ...lostLifeLines(scene.lostLives)];
  if (scene.delivered) lines.push(`You put ${scene.delivered} ${scene.delivered === 1 ? 'piece' : 'pieces'} of food on the Food Stone`);
  return lines;
}

function heroChanges(scene) {
  return scene.heroUpdates.flatMap((u) => {
    const name = state.heroes.find((h) => h.id === u.id)?.name ?? u.id;
    const lines = [];
    if (u.hearts) lines.push(`${name} ${u.hearts < 0 ? 'lost' : 'got back'} ${Math.abs(u.hearts)} ${Math.abs(u.hearts) === 1 ? 'heart' : 'hearts'}`);
    if (u.lives) lines.push(`${name} ${u.lives < 0 ? 'lost' : 'got'} ${Math.abs(u.lives)} ${Math.abs(u.lives) === 1 ? 'life' : 'lives'}`);
    if (u.sleepy) lines.push(`${name} is ${u.sleepy < 0 ? 'less' : 'more'} sleepy`);
    if (u.addItems.length) lines.push(`${name} got: ${u.addItems.join(', ')}`);
    if (u.removeItems.length) lines.push(`${name} no longer has: ${u.removeItems.join(', ')}`);
    return lines;
  });
}

function turnSummary(scene) {
  return el('section', { className: 'what-we-did' },
    el('h3', {}, 'What we did'),
    ...scene.turn.heroes.filter((h) => h.did || h.rolls.length || h.nap).map((h) => {
      const hero = state.heroes.find((x) => x.id === h.id);
      const rolls = h.rolls.map((r) => `d${r.die}: ${r.result}`).join(', ');
      return el('p', { colour: hero?.colour ?? '#888888' }, el('strong', { className: 'hero-name' }, hero?.name ?? h.id), ` ${h.did}`, h.nap && ' Took a cat nap.', rolls && el('span', { className: 'rolls' }, ` (rolled ${rolls})`));
    }),
    scene.turn.note && el('p', {}, scene.turn.note),
    ...lostLifeLines(scene.turn.lostLives).map((line) => el('p', { className: 'lost-life' }, line)));
}

function renderScene() {
  const latest = state.scenes.length;
  const scene = state.scenes[(viewing ?? latest) - 1];
  const changes = changeLines(scene);
  const picker = el('select', { id: 'scene-picker', onchange: (e) => { viewing = Number(e.target.value) === state.scenes.length ? null : Number(e.target.value); render(); } },
    ...state.scenes.map((s) => el('option', { value: String(s.number), selected: s.number === scene.number }, `${s.number}. ${s.title}`)));
  fill('scene',
    el('div', { className: 'scene-bar' },
      el('label', { htmlFor: 'scene-picker' }, 'Scene'), picker,
      viewing && el('button', { type: 'button', onclick: () => { viewing = null; render(); } }, 'Back to now')),
    scene.number === 1 && el('p', { className: 'overview' }, state.campaign.overview),
    el('h2', {}, scene.title),
    ...scene.blocks.map((b) => b.speaker === 'Narrator'
      ? el('p', { className: 'narration' }, b.text)
      : el('blockquote', {}, el('cite', {}, b.speaker), el('p', {}, b.text))),
    changes.length > 0 && el('section', { className: 'changes' },
      el('h3', {}, 'Already done for you'),
      el('ul', {}, ...changes.map((c) => el('li', {}, c)))),
    !scene.turn && el('section', { className: 'ideas' },
      el('h3', {}, 'What do you do?'),
      el('ul', {}, ...scene.ideas.map((i) => el('li', {}, i)), el('li', { className: 'anything' }, 'or anything you can think of!'))),
    scene.turn && turnSummary(scene),
    scene.hairball && el('p', { className: 'hairball' },
      el('strong', {}, 'Hack! Hack! HAIRBALL! '),
      `${state.heroes.find((h) => h.id === scene.hairball)?.name ?? 'Somebody'} coughed one up. Eww! Something strange might happen...`));
}

// Hearts typed in before sitting in a box no longer count, because the box filled them up.
function typedHearts(hero) {
  const d = heroDraft(hero.id);
  return d.hearts === undefined || d.boxesSat !== hero.boxesSat ? hero.hearts : Math.min(d.hearts, hero.maxHearts);
}

function stepper(hero) {
  const d = heroDraft(hero.id);
  const value = () => typedHearts(hero);
  const out = el('output', {}, String(value()));
  const warning = el('p', { className: 'hint', hidden: true }, `At zero, ${hero.name} loses a life when you send this turn.`);
  const warn = () => { warning.hidden = !isCat(hero) || hero.lives === 1 || value() > 0; };
  warn();
  const step = (by) => () => {
    d.hearts = Math.max(0, Math.min(hero.maxHearts, value() + by));
    d.boxesSat = hero.boxesSat;
    out.textContent = String(d.hearts);
    warn();
    saveDraft();
  };
  return el('div', { className: 'stepper', role: 'group', 'aria-label': `${hero.name}'s hearts` },
    el('span', {}, 'Hearts'),
    el('button', { type: 'button', 'aria-label': 'One heart less', onclick: step(-1) }, '−'),
    out,
    el('button', { type: 'button', 'aria-label': 'One heart more', onclick: step(1) }, '+'),
    warning);
}

function heroTurn(hero) {
  const d = heroDraft(hero.id);
  const redraw = (focus) => {
    saveDraft();
    const fresh = heroTurn(hero);
    box.replaceWith(fresh);
    renderMeter();
    fresh.querySelector(focus)?.focus();
  };
  const items = () => d.items ?? [...hero.items];
  const newItem = el('input', { type: 'text', maxLength: 90, className: 'new-item', 'aria-label': `New item for ${hero.name}`, placeholder: 'Found something?' });
  const addItem = (prefix = '') => {
    const name = newItem.value.trim();
    if (!name) return newItem.focus();
    d.items = [...items(), isFood(name) ? name : prefix + name];
    redraw('.new-item');
  };
  newItem.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } });

  const box = el('fieldset', { colour: hero.colour, 'data-hero': hero.id },
    el('legend', { className: 'hero-name' }, hero.name),
    el('label', {}, `What did ${hero.name} do?`,
      el('textarea', { rows: 2, maxLength: 2000, value: d.did, oninput: (e) => { d.did = e.target.value; saveDraft(); } })),
    ...d.rolls.map((roll, i) => el('div', { className: 'roll' },
      el('select', { 'aria-label': 'Dice', onchange: (e) => { roll.die = Number(e.target.value); saveDraft(); } },
        ...DICE.map((n) => el('option', { value: String(n), selected: n === roll.die }, `d${n}`))),
      el('input', { type: 'number', inputMode: 'numeric', min: '1', max: '100', value: roll.result ?? '', 'aria-label': 'Number on the dice', placeholder: 'Number on the dice', oninput: (e) => { roll.result = e.target.value === '' ? null : Number(e.target.value); saveDraft(); } }),
      el('button', { type: 'button', 'aria-label': 'Remove this roll', onclick: () => { d.rolls.splice(i, 1); redraw('.add-roll'); } }, '×'))),
    el('button', { type: 'button', className: 'add-roll', onclick: () => { d.rolls.push({ die: 20, result: null }); redraw('.roll:has(+ .add-roll) input'); } }, 'Add a dice roll'),
    isCat(hero) && el('p', { className: 'cat-line', 'data-sleepy': hero.sleepy }, livesRow(hero), el('span', {}, SLEEPY[hero.sleepy])),
    stepper(hero),
    isCat(hero) && el('label', { className: 'nap' },
      el('input', { type: 'checkbox', checked: d.nap === true, onchange: (e) => { d.nap = e.target.checked; saveDraft(); } }),
      el('span', {}, 'Take a cat nap: wake up fresh, with 2 hearts back')),
    el('div', { className: 'items' },
      ...items().map((item, i) => el('span', { className: 'item' }, item,
        el('button', { type: 'button', 'aria-label': `Remove ${item}`, onclick: () => { d.items = items().filter((_, x) => x !== i); redraw('.new-item'); } }, '×'))),
      newItem,
      el('button', { type: 'button', onclick: () => addItem() }, 'Add item'),
      state.food && el('button', { type: 'button', onclick: () => addItem('Food: ') }, 'Add food')));
  return box;
}

async function submit(event) {
  event.preventDefault();
  if (sending) return;
  const body = {
    campaign: state.campaign.slug,
    scene: state.scenes.length,
    submissionId: draft.submissionId,
    note: draft.note,
    heroes: state.heroes.map((h) => {
      const d = heroDraft(h.id);
      return { id: h.id, did: d.did, rolls: d.rolls.filter((r) => r.result !== null), hearts: typedHearts(h), items: d.items ?? h.items, ...(d.nap && { nap: true }) };
    }),
  };
  sending = true;
  event.submitter.disabled = true;
  const key = draftKey();
  try {
    const res = await fetch('/api/turn', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await res.json();
    message = res.ok ? '' : answer.error;
    if (res.ok) localStorage.removeItem(key);
  } catch {
    message = 'Could not reach the story computer. What you typed is safe, so try again.';
  }
  sending = false;
  event.submitter.disabled = false;
  $('turn-message').textContent = message;
  await poll();
}

function renderTurn() {
  const scene = state.scenes.at(-1);
  if (viewing) return fill('turn');
  if (scene.turn) {
    return fill('turn', el('div', { className: 'sent' },
      el('h2', {}, 'Turn sent!'),
      el('p', {}, 'Tell the DM "updated". The next part of the story will appear here.')));
  }
  draft = loadDraft();
  fill('turn', el('form', { onsubmit: submit },
    el('h2', {}, 'Our turn'),
    ...state.heroes.map(heroTurn),
    el('label', {}, 'Anything else the DM should know?',
      el('textarea', { rows: 2, maxLength: 2000, value: draft.note, oninput: (e) => { draft.note = e.target.value; saveDraft(); } })),
    el('p', { id: 'turn-message', role: 'alert' }, message),
    el('button', { type: 'submit', className: 'send' }, 'Send our turn')));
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
    p.secretClue && el('p', { className: 'secret-clue' }, el('strong', {}, 'One more word is hiding! '), p.secretClue),
  ],
  tiles: (p) => [
    el('ol', { className: 'tiles' }, ...p.words.map((w) => el('li', {},
      el('p', {}, w.clue),
      el('div', { className: 'row' }, ...[...w.letters].map((c) => el('span', { className: 'tile' }, c))),
      el('div', { className: 'row' }, ...[...w.letters].map(() => el('span', { className: 'slot' })))))),
    el('p', { className: 'hint' }, 'Cut out the tiles and slide them into the boxes, or just write the letters in.'),
  ],
  jigsaw: (p) => [jigsaw(p), el('p', { className: 'hint' }, 'Cut out the pieces and put the picture together.')],
  code: (p) => [
    el('p', {}, el('strong', {}, 'Clue: '), p.clue),
    el('div', { className: 'code' }, ...p.words.map((word) => el('div', { className: 'code-word' },
      ...word.map((n) => el('span', { className: 'code-letter' }, pawPrint(n), el('span', { className: 'slot' }, p.given[n] ?? '')))))),
    el('h3', {}, 'Your code book'),
    el('div', { className: 'code book' }, ...p.used.map((n) => el('span', { className: 'code-letter' }, pawPrint(n), el('span', { className: 'slot' }, p.given[n] ?? '')))),
    el('p', { className: 'hint' }, 'Each paw print is always the same letter. Look closely at which toes are filled in. When you work one out, write it everywhere it appears.'),
  ],
  logic: (p) => [
    el('p', { className: 'question' }, p.question),
    el('ol', {}, ...p.clues.map((c) => el('li', {}, c))),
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
      el('p', {}, p.intro),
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

// Moving a hero changes the maps but not the story, and must not disturb someone who is typing.
const storyOnly = (s) => JSON.stringify({ ...s, maps: null });

function render() {
  if (!state.campaign) {
    fill('scene', el('h2', {}, 'No story yet'), el('p', {}, 'Ask the DM to start a new campaign. It will appear here.'));
    fill('turn');
    fill('meter');
    fill('view-maps', el('p', {}, 'Maps will appear here.'));
    fill('view-puzzles', el('p', {}, 'Puzzles will appear here.'));
    fill('view-heroes', el('p', {}, 'Your heroes will appear here.'));
    return;
  }
  $('campaign-title').textContent = state.campaign.title;
  renderScene();
  renderTurn();
  renderMeter();
  renderMaps();
  renderPuzzles();
  renderHeroes();
}

// Redraws without throwing anyone out of the box they are typing in. Cats sit in boxes and
// cough up hairballs at any moment.
function keepTyping(redraw) {
  const controls = () => [...$('turn').querySelectorAll('textarea, input, select, button')];
  const active = document.activeElement;
  const at = controls().indexOf(active);
  const cursor = at >= 0 && active.matches('textarea, input[type=text]') ? [active.selectionStart, active.selectionEnd] : null;
  const half = [...document.querySelectorAll('.new-item')].map((i) => i.value);
  redraw();
  document.querySelectorAll('.new-item').forEach((input, i) => { input.value = half[i] ?? ''; });
  if (at < 0) return;
  const again = controls()[at];
  again?.focus({ preventScroll: true });
  if (cursor && again) again.setSelectionRange(...cursor);
}

async function poll() {
  try {
    const res = await fetch('/api/state', { headers: etag ? { 'If-None-Match': etag } : {} });
    if (res.status !== 304) {
      if (!res.ok) throw new Error('bad state');
      const next = await res.json();
      etag = res.headers.get('ETag');
      const moved = next.scenes?.length !== state?.scenes?.length || next.campaign?.slug !== state?.campaign?.slug;
      const mapsOnly = state?.campaign && storyOnly(state) === storyOnly(next);
      state = next;
      if (moved) { viewing = null; message = ''; }
      if (mapsOnly) renderMaps();
      else if (moved) render();
      else keepTyping(render);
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
  if (!sending) await poll();
  setTimeout(keepPolling, 1500);
}
keepPolling();
