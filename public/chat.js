// The chat with the DM, down the right of the Story page.
import { $, ask, el, fill, newId, post } from './ui.js';
import { dayOf } from './sheet.js';
import { speakButton } from './speak.js';
import { talkButton } from './talk.js';

export const PHASES = { home: 'At home', exploring: 'Exploring', talking: 'Talking', fight: 'Fight!' };
const TIME = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' });
export const timeOf = (at) => TIME.format(new Date(at));

export const chat = { talking: null, total: 0, messages: [], play: { phase: null, order: [], turn: null, rolls: [] }, dm: { status: 'off', problem: null, soFar: [] } };
let getState = () => null;
let changed = () => {};
let busy = false;
let note = '';
let refused = null; // a campaign whose DM would not start, so it is not asked for over and over

const heroes = () => getState()?.heroes ?? [];
// Someone who came along for a day is still in the chat after going home.
const hero = (id) => [...heroes(), ...(getState()?.former ?? [])].find((h) => h.id === id);
const nameOf = (id) => hero(id)?.name ?? id;

// Kept in this browser until it is sent.
const draftKey = () => `say:${chat.talking}`;
function draft() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey()));
    if (saved) return saved;
  } catch { /* unreadable, start again */ }
  return { messageId: newId(), text: '', who: [] };
}
const keep = (change) => localStorage.setItem(draftKey(), JSON.stringify({ ...draft(), ...change }));

const part = (p) => el('div', { className: p.speaker === 'Narrator' ? 'said narrator' : 'said', ...(p.hero && { colour: hero(p.hero)?.colour ?? '#888888' }) },
  p.speaker !== 'Narrator' && el('strong', { className: p.hero ? 'hero-name' : '' }, p.speaker),
  el('p', {}, p.text));
// Players voice themselves, so a hero's words are never read out.
export const spoken = (parts) => parts.filter((p) => !p.hero).map(({ speaker, text }) => ({ speaker, text }));

export function playersBubble(m) {
  const dice = m.rolls.map((r) => `${nameOf(r.hero)} rolled ${r.result} on a d${r.die}`).join(', ');
  return el('div', { className: 'bubble players', colour: m.who.length === 1 ? hero(m.who[0])?.colour ?? '#4d5d60' : '#4d5d60' },
    el('strong', { className: 'hero-name' }, m.who.length ? m.who.map(nameOf).join(' and ') : 'Everyone'),
    m.text && el('p', {}, m.text),
    dice && el('p', { className: 'rolled' }, dice));
}

function bubble(m) {
  if (m.from === 'players') return playersBubble(m);
  if (m.from === 'game') return el('div', { className: 'game-line' }, m.scene ? `New scene: ${m.title}` : m.lines.join('. '), speakButton([{ speaker: 'Narrator', text: m.scene ? `New scene. ${m.title}.` : `${m.lines.join('. ')}.` }]));
  const aloud = spoken(m.parts);
  return el('div', { className: 'bubble dm' }, el('div', { className: 'parts' }, ...m.parts.map(part)), aloud.length > 0 && speakButton(aloud));
}

// Follows along only if the reader is already at the bottom. The words still being written are
// inside the log too, so swapping them for the finished message does not move anything.
function addToLog(draw) {
  const log = $('log');
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  draw();
  if (atEnd) log.scrollTop = log.scrollHeight;
}

let lastDay = null;
function addMessages(messages) {
  addToLog(() => {
    for (const m of messages) {
      const day = dayOf(m.at);
      if (day !== lastDay) $('so-far').before(el('div', { className: 'day' }, day));
      lastDay = day;
      $('so-far').before(bubble(m));
    }
  });
}

function redrawLog() {
  $('log').replaceChildren($('so-far'));
  lastDay = null;
  addMessages(chat.messages);
  $('log').scrollTop = $('log').scrollHeight;
}

function drawSoFar() {
  const { status, soFar } = chat.dm;
  addToLog(() => fill('so-far', ...(status !== 'thinking' ? [] : soFar.length
    ? [el('div', { className: 'bubble dm writing' }, el('div', { className: 'parts' }, ...soFar.map(part)))]
    : [el('p', { className: 'thinking' }, 'The DM is thinking...')])));
}

export function phaseTags() {
  const { phase, order, turn } = chat.play;
  return [
    phase && el('span', { className: 'tag phase', 'data-phase': phase }, PHASES[phase]),
    turn && el('span', { className: 'tag turn', colour: hero(turn)?.colour ?? '#7d2020' }, `${nameOf(turn)}'s turn`),
    order.length > 0 && el('ol', { className: 'order', 'aria-label': 'Turn order' }, ...order.map((o) => el('li', { ...(o === turn && { 'aria-current': 'true' }) }, nameOf(o)))),
  ];
}

async function start() {
  if (busy) return;
  busy = true;
  note = '';
  drawControls();
  const campaign = chat.talking;
  const answer = await post('/api/dm', { campaign });
  busy = false;
  refused = answer.ok ? null : campaign;
  note = answer.ok ? '' : answer.error;
  drawControls();
  hurry();
}

// The DM sits down by themselves when a campaign is opened. A button is needed only after trouble.
function startPanel() {
  if (!getState()?.campaign) return el('div', { className: 'start' }, el('a', { className: 'button', href: '/' }, 'Choose a campaign'));
  const { status, problem } = chat.dm;
  const trouble = status === 'stopped' ? `The DM had to stop: ${problem} Nothing you said is lost.` : refused === chat.talking && note;
  return el('div', { className: 'start' }, ...(trouble
    ? [el('p', { role: 'alert', className: 'problem' }, trouble), el('button', { type: 'button', className: 'send', disabled: busy, onclick: start }, 'Bring the DM back')]
    : [el('p', { className: 'thinking', role: 'status' }, 'The DM is sitting down...')]));
}

function rollBoxes() {
  const { rolls } = chat.play;
  return rolls.length > 0 && el('fieldset', { className: 'rolls-wanted' },
    el('legend', {}, 'Roll the dice!'),
    ...rolls.map((r, i) => el('label', { colour: hero(r.hero)?.colour ?? '#888888' },
      el('span', {}, el('strong', { className: 'hero-name' }, nameOf(r.hero)), ` Roll a d${r.die} ${r.why}`),
      el('input', { type: 'number', inputMode: 'numeric', min: '1', max: String(r.die), oninput: () => say(''), 'data-roll': i, placeholder: `1 to ${r.die}` }))));
}

function whoPicker() {
  const { who } = draft();
  const pick = (id, label, colour = '#4d5d60') => el('button', {
    type: 'button', className: 'pick', colour, 'aria-pressed': String(id ? who.includes(id) : !who.length),
    onclick: () => { keep({ who: !id ? [] : who.includes(id) ? who.filter((w) => w !== id) : [...who, id] }); $('who').replaceWith(whoPicker()); $('words').focus(); },
  }, label);
  return el('div', { id: 'who', role: 'group', 'aria-label': 'Who is this?' }, pick(null, 'Everyone'), ...heroes().map((h) => pick(h.id, h.name, h.colour)));
}

async function send(event) {
  event.preventDefault();
  if (busy || chat.dm.status !== 'ready') return;
  const inputs = [...document.querySelectorAll('[data-roll]')];
  const bad = inputs.find((i) => !i.checkValidity());
  if (bad) return say(`That dice can only show ${bad.placeholder}.`);
  const rolls = inputs.filter((i) => i.value !== '').map((i) => {
    const { hero: id, die } = chat.play.rolls[Number(i.dataset.roll)];
    return { hero: id, die, result: Number(i.value) };
  });
  const { messageId, text } = draft();
  let { who } = draft();
  if (!text.trim() && !rolls.length) return say('Say something first.');
  if (!who.length && !text.trim()) who = [...new Set(rolls.map((r) => r.hero))];
  busy = true;
  $('send').disabled = true;
  const key = draftKey();
  const answer = await post('/api/say', { campaign: chat.talking, messageId, who, text, rolls });
  busy = false;
  if (answer.ok) {
    localStorage.removeItem(key);
    drawn = ''; // an empty box, and back to Everyone
  }
  note = answer.ok ? '' : answer.error;
  drawControls();
  hurry();
}

// What was said goes after anything already typed, to be read and fixed before it is sent.
function talked(words) {
  const text = [draft().text.trimEnd(), words].filter(Boolean).join(' ').slice(0, 4000);
  keep({ text });
  if ($('words')) {
    $('words').value = text;
    $('words').focus();
    $('words').setSelectionRange(text.length, text.length);
  }
  say('');
}

function say(words) {
  note = words;
  if ($('say-note')) $('say-note').textContent = words;
}

const running = () => ['ready', 'thinking'].includes(chat.dm.status);
let drawn = '';

// The bottom of the chat. Redrawn only when it has to be, so nobody is thrown out of a box.
export function drawControls() {
  const now = JSON.stringify([running(), chat.dm.problem, chat.talking, chat.play.rolls, heroes().map((h) => [h.id, h.name]), busy && !running(), refused, getState()?.campaign]);
  if (now !== drawn || !$('controls').childElementCount) {
    drawn = now;
    const focused = document.activeElement?.id === 'words' ? [$('words').selectionStart, $('words').selectionEnd] : null;
    fill('controls', !running() ? startPanel() : el('form', { noValidate: true, onsubmit: send },
      rollBoxes(),
      heroes().length > 0 && whoPicker(),
      el('textarea', {
        id: 'words', rows: 3, maxLength: 4000, value: draft().text, 'aria-label': 'What do you do?', placeholder: 'What do you do, or say?',
        oninput: (e) => keep({ text: e.target.value }),
        onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); } },
      }),
      el('p', { id: 'say-note', role: 'alert' }),
      el('div', { className: 'send-row' }, talkButton({ words: talked, trouble: say }), el('button', { id: 'send', type: 'submit', className: 'send' }, 'Send'))));
    if (focused) { $('words')?.focus({ preventScroll: true }); $('words')?.setSelectionRange(...focused); }
  }
  if ($('send')) {
    $('send').disabled = busy || chat.dm.status !== 'ready';
    $('send').textContent = chat.dm.status === 'ready' ? 'Send' : 'The DM is talking...';
  }
  say(note);
}

let polling = Promise.resolve();
const poll = () => (polling = polling.catch(() => {}).then(fetchChat));

async function fetchChat() {
  const res = await ask(`/api/chat?after=${chat.total}`);
  if (!res.ok) throw new Error('bad chat');
  let next = await res.json();
  const before = JSON.stringify([chat.play, chat.talking, chat.total]);
  if (next.talking !== chat.talking || next.total < chat.total) {
    if (chat.total) next = await (await ask('/api/chat')).json();
    Object.assign(chat, next);
    redrawLog();
  } else {
    chat.messages.push(...next.messages);
    Object.assign(chat, { ...next, messages: chat.messages });
    addMessages(next.messages);
  }
  drawSoFar();
  drawControls();
  if (chat.dm.status === 'off' && chat.talking && refused !== chat.talking) start();
  if (before !== JSON.stringify([chat.play, chat.talking, chat.total])) changed();
}

// Asks again soon while the DM talks, and now and then otherwise.
let timer = null;
let round = 0;
async function hurry() {
  clearTimeout(timer);
  const mine = ++round;
  try { await poll(); } catch { /* the page already says it has lost touch */ }
  if (mine === round) timer = setTimeout(hurry, chat.dm.status === 'thinking' ? 300 : 1000);
}

// Hero names and colours may have arrived after the first messages.
export function refreshChat() {
  redrawLog();
  drawControls();
}

export function startChat(stateNow, onChange) {
  getState = stateNow;
  changed = onChange;
  hurry();
}
