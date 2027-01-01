import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Store, StoreError } from './lib/store.js';

const here = import.meta.dirname;
const store = new Store(process.env.DND_CAMPAIGNS ?? path.join(here, 'campaigns'), {
  hairballs: process.env.DND_HAIRBALLS === undefined ? undefined : Number(process.env.DND_HAIRBALLS),
});
const port = Number(process.env.PORT ?? 4242);

// A fixed list, so no request can reach any other file, least of all the DM's secrets.
const pages = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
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

async function readJson(req) {
  // Requiring JSON stops other websites posting turns from a family member's browser.
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new StoreError('Send JSON');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 128 * 1024) throw new StoreError('That turn is too big');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new StoreError('That was not valid JSON');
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
  if (req.method === 'POST' && url === '/api/turn') {
    return send(res, 200, store.submitTurn(await readJson(req)));
  }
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
    send(res, status, { error: known ? e.message : 'Something went wrong. Check the server terminal.' });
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
