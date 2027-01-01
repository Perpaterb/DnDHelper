// The chat with the DM, down the right of the Story page.
import { $, el, fill, newId, post } from './ui.js';
import { speakButton } from './speak.js';

export const PHASES = { home: 'At home', exploring: 'Exploring', talking: 'Talking', fight: 'Fight!' };
const TIME = new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
export const dayOf = (at) => DAY.format(new Date(at));
export const timeOf = (at) => TIME.format(new Date(at));

export const chat = { talking: null, total: 0, messages: [], play: { phase: null, order: [], turn: null, rolls: [] }, dm: { status: 'off', problem: null, soFar: [] } };
let getState = () => null;
let changed = () => {};
let busy = false;
let note = '';
let backup = null;

const heroes = () => getState()?.heroes ?? [];
const hero = (id) => heroes().find((h) => h.id === id);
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

async function start(body) {
  if (busy) return;
  busy = true;
  note = '';
  drawControls();
  const answer = await post('/api/dm', body);
  busy = false;
  note = answer.ok ? '' : answer.error;
  drawControls();
  hurry();
}

// The buttons that bring the DM to the table.
function startPanel() {
  const state = getState();
  const { status, problem } = chat.dm;
  const current = state?.campaign;
  const others = (state?.campaigns ?? []).filter((c) => c.slug !== current?.slug);
  const go = (label, body, className = '') => el('button', { type: 'button', className, disabled: busy, onclick: () => start(body) }, label);
  return el('div', { className: 'start' },
    status === 'stopped' && el('p', { role: 'alert', className: 'problem' }, `The DM had to stop: ${problem} Nothing you said is lost.`),
    current && go(status === 'stopped' ? 'Bring the DM back' : `Continue ${current.title}`, { campaign: current.slug }, 'send'),
    state?.planning && go('Carry on planning our new campaign', { fresh: true }, 'send'),
    ...others.map((c) => go(`Continue ${c.title}`, { campaign: c.slug })),
    !state?.planning && go('Start a new campaign', { fresh: true }));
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

function say(words) {
  note = words;
  if ($('say-note')) $('say-note').textContent = words;
}

const running = () => ['ready', 'thinking'].includes(chat.dm.status);
let drawn = '';

// The bottom of the chat. Redrawn only when it has to be, so nobody is thrown out of a box.
export function drawControls() {
  const now = JSON.stringify([running(), chat.dm.problem, chat.talking, chat.play.rolls, heroes().map((h) => [h.id, h.name]), busy && !running(), getState()?.campaigns, getState()?.planning]);
  if (now !== drawn || !$('controls').childElementCount) {
    drawn = now;
    const focused = document.activeElement?.id === 'words' ? [$('words').selectionStart, $('words').selectionEnd] : null;
    fill('controls', !running() ? startPanel() : el('form', { noValidate: true, onsubmit: send },
      rollBoxes(),
      heroes().length > 0 && whoPicker(),
      el('textarea', {
        id: 'words', rows: 3, maxLength: 4000, value: draft().text, 'aria-label': 'What do you do?', placeholder: heroes().length ? 'What do you do, or say?' : 'Tell the DM your ideas',
        oninput: (e) => keep({ text: e.target.value }),
        onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form.requestSubmit(); } },
      }),
      el('p', { id: 'say-note', role: 'alert' }),
      el('button', { id: 'send', type: 'submit', className: 'send' }, 'Send')));
    if (focused) { $('words')?.focus({ preventScroll: true }); $('words')?.setSelectionRange(...focused); }
  }
  if ($('send')) {
    $('send').disabled = busy || chat.dm.status !== 'ready';
    $('send').textContent = chat.dm.status === 'ready' ? 'Send' : 'The DM is talking...';
  }
  say(note);
}

function drawBackup() {
  if (!backup?.available) return fill('backup');
  const { last, waiting, problem, saving } = backup;
  fill('backup',
    el('button', { type: 'button', disabled: saving === true, onclick: saveBackup }, saving ? 'Backing up...' : 'Back up now'),
    el('span', { role: 'status' }, problem ?? `${last ? `Last backed up ${dayOf(last)}, ${timeOf(last)}.` : 'Never backed up.'} ${waiting ? 'There is new progress to back up.' : 'Everything is backed up.'}`));
}

async function saveBackup() {
  backup = { ...backup, saving: true };
  drawBackup();
  const { ok, saved, ...rest } = await post('/api/backup');
  backup = { ...backup, ...rest, saving: false, problem: ok && saved ? undefined : 'The backup did not work. Your game is still safe on this computer. Check the internet and try again.' };
  drawBackup();
}

async function lookAtBackup() {
  if (!backup?.saving && !backup?.problem) {
    try {
      const answer = await (await fetch('/api/backup')).json();
      if (!backup?.saving) { backup = answer; drawBackup(); }
    } catch { /* offline, which the page already says */ }
  }
  setTimeout(lookAtBackup, 20_000);
}

let polling = Promise.resolve();
const poll = () => (polling = polling.catch(() => {}).then(fetchChat));

async function fetchChat() {
  const res = await fetch(`/api/chat?after=${chat.total}`);
  if (!res.ok) throw new Error('bad chat');
  let next = await res.json();
  const before = JSON.stringify([chat.play, chat.talking, chat.total]);
  if (next.talking !== chat.talking || next.total < chat.total) {
    if (chat.total) next = await (await fetch('/api/chat')).json();
    Object.assign(chat, next);
    redrawLog();
  } else {
    chat.messages.push(...next.messages);
    Object.assign(chat, { ...next, messages: chat.messages });
    addMessages(next.messages);
  }
  drawSoFar();
  drawControls();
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
  lookAtBackup();
}
