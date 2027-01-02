import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Store, StoreError } from './lib/store.js';
import { DmSession } from './lib/dm-session.js';
import { Listener, RATE } from './lib/listen.js';
import { Speech, leadIn } from './lib/voice.js';

const here = import.meta.dirname;
const store = new Store(process.env.DND_CAMPAIGNS ?? path.join(here, 'campaigns'), {
  hairballs: process.env.DND_HAIRBALLS === undefined ? undefined : Number(process.env.DND_HAIRBALLS),
});
const dm = new DmSession(store, { command: process.env.DND_CLAUDE, model: process.env.DND_MODEL });
const speech = new Speech(process.env.DND_VOICE_WORKER);
const listener = new Listener(process.env.DND_LISTEN_WORKER);
const port = Number(process.env.PORT ?? 4242);

// A fixed list, so no request can reach any other file, least of all the DM's secrets.
const pages = {
  '/': ['home.html', 'text/html; charset=utf-8'],
  '/home.js': ['home.js', 'text/javascript; charset=utf-8'],
  '/sheet.js': ['sheet.js', 'text/javascript; charset=utf-8'],
  '/play': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/ui.js': ['ui.js', 'text/javascript; charset=utf-8'],
  '/chat.js': ['chat.js', 'text/javascript; charset=utf-8'],
  '/speak.js': ['speak.js', 'text/javascript; charset=utf-8'],
  '/talk.js': ['talk.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/table': ['table.html', 'text/html; charset=utf-8'],
  '/table.js': ['table.js', 'text/javascript; charset=utf-8'],
  '/table.css': ['table.css', 'text/css; charset=utf-8'],
};

function send(res, status, body, headers = {}) {
  const json = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(json ? JSON.stringify(body) : body);
}

async function readBody(req, most, tooBig) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > most) throw new StoreError(tooBig);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  // Requiring JSON stops other websites posting messages from a family member's browser.
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new StoreError('Send JSON');
  const body = await readBody(req, 128 * 1024, 'That message is too big');
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new StoreError('That was not valid JSON');
  }
}

// Opens a campaign for everyone, on every screen. Only one is played at a time, so another
// campaign's DM stops, and its place is kept.
function open(body) {
  if (store.active() !== body?.campaign) {
    store.use(body?.campaign);
    dm.stop();
  }
  return startDm(body);
}

function startDm(body) {
  if (!store.active() || body?.campaign !== store.active()) throw new StoreError('A different campaign is open now. Have a look at the home screen.', 'conflict');
  if (dm.running) return { started: false };
  dm.start();
  return { started: true };
}

function say(body) {
  if (dm.status === 'thinking') throw new StoreError('The DM is still talking. Try again in a moment.', 'conflict');
  if (!dm.running) throw new StoreError('The DM is not here. Bring them back first.', 'conflict');
  const { message, repeated } = store.playersSay(body);
  if (!repeated) dm.answer(message);
  return { repeated };
}

// Only characters have voices. Players voice themselves.
async function speak(body, res) {
  const { characters } = store.state();
  const who = characters.find((c) => c.name === body?.speaker);
  if (!who) throw new StoreError('Nobody by that name has a voice');
  if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 500) throw new StoreError('Ask for 1 to 500 characters at a time');
  const stopped = new AbortController();
  res.on('close', () => { if (!res.writableFinished) stopped.abort(); });
  try {
    const sound = await speech.say(who.voice, body.text.trim(), stopped.signal);
    return send(res, 200, sound, { 'Content-Type': 'audio/wav', 'X-Lead-In': leadIn(sound) });
  } catch (e) {
    if (stopped.signal.aborted) return undefined;
    console.error('Could not make speech:', e.message);
    return send(res, 503, { error: 'The voices are not working. Check the server terminal.' });
  }
}

// What somebody said, as words for the chat box. Nothing is sent to the DM or saved.
async function listen(req, res) {
  // Like JSON above, this type keeps other websites out.
  if (req.headers['content-type'] !== 'application/octet-stream') throw new StoreError('Send sound');
  const sound = await readBody(req, 65 * RATE * 2, 'That was too long. Talk for up to a minute at a time.');
  const { heroes, characters } = store.state();
  const stopped = new AbortController();
  res.on('close', () => { if (!res.writableFinished) stopped.abort(); });
  try {
    return send(res, 200, { text: await listener.hear(sound, [...(heroes ?? []), ...(characters ?? [])].map((c) => c.name), stopped.signal) });
  } catch (e) {
    if (stopped.signal.aborted) return undefined;
    console.error('Could not listen:', e.message);
    return send(res, 503, { error: 'Listening is not working. Check the server terminal. You can still type.' });
  }
}

async function handle(req, res) {
  const url = req.url.split('?')[0];
  if (req.method === 'GET' && Object.hasOwn(pages, url)) {
    const [file, type] = pages[url];
    return send(res, 200, fs.readFileSync(path.join(here, 'public', file)), { 'Content-Type': type });
  }
  if (req.method === 'GET' && ['/api/state', '/api/table'].includes(url)) {
    const body = JSON.stringify(url === '/api/state' ? store.state() : store.table());
    const etag = `"${createHash('sha1').update(body).digest('hex')}"`;
    if (req.headers['if-none-match'] === etag) return send(res, 304, '', { ETag: etag });
    return send(res, 200, body, { ETag: etag });
  }
  const picture = /^\/(maps|puzzles)\/([a-z0-9-]+)\.png$/.exec(url);
  if (req.method === 'GET' && picture) {
    const png = store.picture(picture[1], picture[2]);
    if (png) return send(res, 200, png, { 'Content-Type': 'image/png' });
  }
  if (req.method === 'GET' && url === '/api/home') {
    const home = store.home();
    return send(res, 200, { ...home, campaigns: home.campaigns.map((c) => ({ ...c, running: c.open && dm.running })) });
  }
  if (req.method === 'POST' && url === '/api/open') return send(res, 200, open(await readJson(req)));
  if (req.method === 'GET' && url === '/api/chat') {
    const after = Number(new URL(req.url, 'http://localhost').searchParams.get('after') ?? 0);
    return send(res, 200, { ...store.chat(Number.isInteger(after) && after > 0 ? after : 0), dm: dm.view() });
  }
  if (req.method === 'POST' && url === '/api/dm') return send(res, 200, startDm(await readJson(req)));
  if (req.method === 'POST' && url === '/api/say') return send(res, 200, say(await readJson(req)));
  if (req.method === 'POST' && url === '/api/voice') {
    store.setVoice(await readJson(req));
    return send(res, 200, {});
  }
  if (req.method === 'POST' && url === '/api/speak') return speak(await readJson(req), res);
  if (req.method === 'POST' && url === '/api/listen') return listen(req, res);
  if (req.method === 'POST' && url === '/api/move') {
    return send(res, 200, store.moveHero(await readJson(req), { player: true }));
  }
  return send(res, 404, { error: 'Not found' });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    const known = e instanceof StoreError;
    if (!known) console.error(e);
    if (res.headersSent) return res.end();
    const status = !known ? 500 : e.code === 'conflict' ? 409 : 400;
    // A message turned away half read would block whatever came next on the same connection.
    const last = req.complete ? {} : { Connection: 'close' };
    send(res, status, { error: known ? e.message : 'Something went wrong. Check the server terminal.' }, last);
  });
});

server.listen(port, '0.0.0.0', () => {
  const actual = server.address().port;
  console.log(`Story screen: http://localhost:${actual}`);
  console.log(`Table screen: http://localhost:${actual}/table`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list) {
      if (a.family === 'IPv4' && !a.internal && /^(192\.168|10)\./.test(a.address)) console.log(`On other devices: http://${a.address}:${actual}`);
    }
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    dm.stop();
    speech.stop();
    listener.stop();
    process.exit();
  });
}
