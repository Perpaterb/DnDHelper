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

function changeLines(scene) {
  return scene.heroUpdates.flatMap((u) => {
    const name = state.heroes.find((h) => h.id === u.id)?.name ?? u.id;
    const lines = [];
    if (u.hearts) lines.push(`${name} ${u.hearts < 0 ? 'lost' : 'got back'} ${Math.abs(u.hearts)} ${Math.abs(u.hearts) === 1 ? 'heart' : 'hearts'}`);
    if (u.addItems.length) lines.push(`${name} got: ${u.addItems.join(', ')}`);
    if (u.removeItems.length) lines.push(`${name} no longer has: ${u.removeItems.join(', ')}`);
    return lines;
  });
}

function turnSummary(scene) {
  return el('section', { className: 'what-we-did' },
    el('h3', {}, 'What we did'),
    ...scene.turn.heroes.filter((h) => h.did || h.rolls.length).map((h) => {
      const hero = state.heroes.find((x) => x.id === h.id);
      const rolls = h.rolls.map((r) => `d${r.die}: ${r.result}`).join(', ');
      return el('p', { colour: hero?.colour ?? '#888888' }, el('strong', { className: 'hero-name' }, hero?.name ?? h.id), ` ${h.did}`, rolls && el('span', { className: 'rolls' }, ` (rolled ${rolls})`));
    }),
    scene.turn.note && el('p', {}, scene.turn.note));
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
    scene.turn && turnSummary(scene));
}

function stepper(hero) {
  const d = heroDraft(hero.id);
  const value = () => d.hearts ?? hero.hearts;
  const out = el('output', {}, String(value()));
  const step = (by) => () => {
    d.hearts = Math.max(0, Math.min(hero.maxHearts, value() + by));
    out.textContent = String(d.hearts);
    saveDraft();
  };
  return el('div', { className: 'stepper', role: 'group', 'aria-label': `${hero.name}'s hearts` },
    el('span', {}, 'Hearts'),
    el('button', { type: 'button', 'aria-label': 'One heart less', onclick: step(-1) }, '−'),
    out,
    el('button', { type: 'button', 'aria-label': 'One heart more', onclick: step(1) }, '+'));
}

function heroTurn(hero) {
  const d = heroDraft(hero.id);
  const redraw = (focus) => {
    saveDraft();
    const fresh = heroTurn(hero);
    box.replaceWith(fresh);
    fresh.querySelector(focus)?.focus();
  };
  const items = () => d.items ?? [...hero.items];
  const newItem = el('input', { type: 'text', maxLength: 100, className: 'new-item', 'aria-label': `New item for ${hero.name}`, placeholder: 'Found something?' });
  const addItem = () => {
    if (!newItem.value.trim()) return;
    d.items = [...items(), newItem.value.trim()];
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
    stepper(hero),
    el('div', { className: 'items' },
      ...items().map((item, i) => el('span', { className: 'item' }, item,
        el('button', { type: 'button', 'aria-label': `Remove ${item}`, onclick: () => { d.items = items().filter((_, x) => x !== i); redraw('.new-item'); } }, '×'))),
      newItem,
      el('button', { type: 'button', onclick: addItem }, 'Add item')));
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
      return { id: h.id, did: d.did, rolls: d.rolls.filter((r) => r.result !== null), hearts: d.hearts ?? h.hearts, items: d.items ?? h.items };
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

function renderHeroes() {
  fill('view-heroes',
    el('button', { type: 'button', className: 'print', onclick: () => print() }, 'Print the sheets'),
    ...state.heroes.map((h) => el('article', { className: 'sheet', colour: h.colour },
      el('h2', { className: 'hero-name' }, h.name),
      el('p', { className: 'who' }, `${h.kind}, ${h.role}`),
      el('p', {}, h.about),
      el('p', { className: 'vitals' }, hearts(h), el('span', {}, `Armour ${h.armour}`)),
      el('h3', {}, 'Abilities'),
      el('p', { className: 'hint' }, 'Roll a d20 and add this number.'),
      el('dl', { className: 'abilities' }, ...Object.entries(h.abilities).map(([name, bonus]) => el('div', {}, el('dt', {}, name), el('dd', {}, SIGNS.format(bonus))))),
      el('h3', {}, 'Special moves'),
      ...h.moves.map((m) => el('div', { className: 'move' }, el('h4', {}, m.name), el('p', {}, m.what), el('p', { className: 'dice' }, m.roll))),
      el('h3', {}, 'Items'),
      el('ul', { className: 'bag' }, ...(h.items.length ? h.items.map((i) => el('li', {}, i)) : [el('li', {}, 'Nothing yet')])))));
}

function render() {
  if (!state.campaign) {
    fill('scene', el('h2', {}, 'No story yet'), el('p', {}, 'Ask the DM to start a new campaign. It will appear here.'));
    fill('turn');
    fill('view-heroes', el('p', {}, 'Your heroes will appear here.'));
    return;
  }
  $('campaign-title').textContent = state.campaign.title;
  renderScene();
  renderTurn();
  renderHeroes();
}

async function poll() {
  try {
    const res = await fetch('/api/state', { headers: etag ? { 'If-None-Match': etag } : {} });
    if (res.status !== 304) {
      if (!res.ok) throw new Error('bad state');
      const next = await res.json();
      etag = res.headers.get('ETag');
      const moved = next.scenes?.length !== state?.scenes?.length || next.campaign?.slug !== state?.campaign?.slug;
      state = next;
      if (moved) { viewing = null; message = ''; }
      render();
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
