// What the live DM is told: everything at the start, then how things stand with each message.
import fs from 'node:fs';
import path from 'node:path';

const guide = path.join(import.meta.dirname, '..', 'docs', 'dm-live.md');
const RECENT = 60;

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '');

function readAll(dir) {
  if (!fs.existsSync(dir)) return '';
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
    .map((f) => {
      const { picture, rows, ...rest } = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); // the drawings themselves are no help
      return `${f.slice(0, -5)}: ${JSON.stringify({ ...rest, ...(rows && { rows }) })}`;
    }).join('\n');
}

export function saidLine(m, heroes) {
  const name = (id) => heroes.find((h) => h.id === id)?.name ?? id;
  if (m.from === 'dm') return m.parts.map((p) => `[${p.speaker}] ${p.text}`).join('\n');
  if (m.from === 'game') return m.scene ? `(New scene: ${m.title})` : `(${m.lines.join('. ')})`;
  const who = m.who.length ? m.who.map(name).join(' and ') : 'The family';
  const dice = m.rolls.map((r) => `${name(r.hero)} rolled ${r.result} on a d${r.die}`).join(', ');
  return `${who}: ${[m.text, dice && `(${dice})`].filter(Boolean).join(' ')}`;
}

// The system prompt. It lasts the whole session, even when a long chat is shortened.
export function briefing(store) {
  const parts = [read(guide)];
  const slug = store.active();
  if (slug) {
    const dir = path.join(store.dir(slug), 'dm');
    const state = store.state();
    parts.push(
      `# The campaign\n${state.campaign.title}. ${state.campaign.overview}`,
      `# The heroes\n${JSON.stringify(state.heroes)}`,
      `# Your secret plan. Never tell the players\n${read(path.join(dir, 'secrets.md')) || 'None yet. Make one up and keep it with the remember tool.'}`,
      `# Your notes so far. Private\n${read(path.join(dir, 'story-so-far.md')) || 'None yet.'}`,
      `# Maps, with your secrets on them\n${readAll(path.join(dir, 'maps')) || 'None. Play without one.'}`,
      `# Puzzles the players can print, with the answers. Never give an answer away\n${readAll(path.join(dir, 'puzzles')) || 'None.'}`);
  } else {
    parts.push('# Planning a new campaign\nThere is no campaign yet. Follow "Starting a new campaign".');
  }
  return parts.join('\n\n');
}

// How things stand, sent with every message so the DM never works from old numbers.
export function now(store) {
  if (!store.active()) return 'There is no campaign yet.';
  const { heroes, play, scene, hairball } = store.status();
  const table = store.tableStatus();
  return JSON.stringify({
    phase: play.phase, order: play.order, turn: play.turn,
    scene: scene.title,
    heroes: heroes.map(({ id, hearts, maxHearts, lives, sleepy, items }) => ({ id, hearts: `${hearts} of ${maxHearts}`, lives, sleepy, items, square: table.heroes?.[id] })),
    map: table.map, creatures: table.creatures,
    hairballThisScene: hairball && { hero: hairball.hero, strange: hairball.strange },
  });
}

const behind = (store) => `\n\n(For you only, never to be read out. How things stand: ${now(store)})`;

export function opening(store) {
  const heroes = store.state().heroes ?? [];
  const messages = store.messages();
  const recent = messages.slice(-RECENT).map((m) => saidLine(m, heroes)).join('\n');
  const scene = store.active() && `The scene showing now:\n${store.status().scene.blocks.map((b) => `[${b.speaker}] ${b.text}`).join('\n')}`;
  const last = messages.at(-1);
  const ask = !messages.length ? 'The family has just sat down to play. Welcome them and begin.'
    : last.from === 'players' ? 'You were interrupted before answering the last thing they said. Answer it now.'
      : 'The family is back. Say in one or two sentences where things were up to, then ask what they do. If you were waiting for dice, ask for them again.';
  return [scene, recent && `The chat so far, latest last:\n${recent}`, ask].filter(Boolean).join('\n\n') + behind(store);
}

export function reply(store, message) {
  return saidLine(message, store.state().heroes ?? []) + behind(store);
}
