// The front door: every campaign, and every character.
import { $, el, fill, post, tabs } from './ui.js';
import { dayOf, sheet } from './sheet.js';

let drawn = '';

async function openCampaign(slug) {
  const answer = await post('/api/open', { campaign: slug });
  if (answer.ok) return location.assign('/play');
  $('trouble').textContent = answer.error;
  $('trouble').hidden = false;
}

const people = (heroes) => el('ul', { className: 'people', 'aria-label': 'Characters' },
  ...(heroes.length ? heroes.map((h) => el('li', { colour: h.colour }, h.name)) : [el('li', {}, 'Nobody yet')]));

function campaignCard(c, running) {
  const pauses = running && running.slug !== c.slug;
  return el('article', { className: 'campaign', 'data-campaign': c.slug },
    el('div', { className: 'labels' },
      c.running && el('span', { className: 'tag phase' }, 'Playing now'),
      c.test && el('span', { className: 'tag test' }, 'Test: characters are not changed')),
    el('h2', {}, c.title),
    el('p', { className: 'hint' }, `Story: ${c.story}`),
    people(c.heroes),
    el('p', {}, `Up to: ${c.scene}`),
    el('p', { className: 'hint' }, c.lastPlayed ? `Last played ${dayOf(c.lastPlayed)}` : 'Not started yet'),
    el('button', { type: 'button', className: 'send', onclick: () => openCampaign(c.slug) }, `Open ${c.title}`),
    pauses && el('p', { className: 'hint' }, `This pauses ${running.title} and keeps its place.`));
}

function where(c) {
  if (c.retired) return el('p', { className: 'playing' }, `Retired ${dayOf(c.retired.at)}, in ${c.retired.campaign}. ${c.retired.how}`);
  return el('p', { className: 'playing' }, c.playing.length ? `Playing in ${c.playing.map((p) => p.title + (p.test ? ' (test)' : '')).join(' and ')}` : 'Free for an adventure');
}

function draw({ campaigns, characters }) {
  const running = campaigns.find((c) => c.running);
  campaigns.sort((a, b) => a.test - b.test || (b.lastPlayed ?? '').localeCompare(a.lastPlayed ?? '') || a.title.localeCompare(b.title)); // tests last
  fill('view-campaigns', ...(campaigns.length ? campaigns.map((c) => campaignCard(c, running)) : [el('p', {}, 'No campaigns yet.')]));
  const active = characters.filter((c) => !c.retired);
  const retired = characters.filter((c) => c.retired);
  fill('view-characters',
    active.length > 0 && el('button', { type: 'button', className: 'print', onclick: () => print() }, 'Print the sheets'),
    el('div', { className: 'sheets' }, ...(active.length ? active.map((c) => sheet(c, where(c))) : [el('p', {}, 'No characters yet.')])),
    retired.length > 0 && el('section', { className: 'hall' }, el('h2', {}, 'Hall of Heroes'),
      el('div', { className: 'sheets' }, ...retired.map((c) => sheet(c, where(c))))));
}

async function poll() {
  try {
    const res = await fetch('/api/home');
    if (!res.ok) throw new Error('bad answer');
    const text = await res.text();
    if (text !== drawn) draw(JSON.parse(text));
    drawn = text;
    $('offline').hidden = true;
  } catch {
    $('offline').hidden = false;
  }
  setTimeout(poll, 2000);
}

tabs();
poll();
