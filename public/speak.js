// Little speaker buttons. One thing is read at a time, and pressing again stops it.
import { el } from './ui.js';

const ICON = { off: '🔊', waiting: '⏳', on: '⏹' };
let playing = null; // { key, stop }
const key = (parts) => JSON.stringify(parts);

// Short pieces, so the first words come quickly and the next are made while they play.
export function pieces({ speaker, text }) {
  const sentences = [...new Intl.Segmenter('en-AU', { granularity: 'sentence' }).segment(text)].map((s) => s.segment.trim());
  const short = sentences.flatMap((s) => (s.length <= 300 ? [s] : s.match(/.{1,300}(?:\s|$)|.{1,300}/gs)));
  const joined = [];
  for (const s of short.filter((x) => /[\p{L}\p{N}]/u.test(x))) {
    if (joined.length && joined.at(-1).length + s.length < 60) joined[joined.length - 1] += ` ${s}`;
    else joined.push(s.trim());
  }
  return joined.map((words) => ({ speaker, text: words }));
}

// Speakers doze off when nothing is playing, and miss the first words while they wake up.
// So a moment of hiss, far too quiet to hear, goes in front. Sounds are 16-bit WAVs with a 44 byte header.
const WAKE = 1.2; // seconds
const DOZE = 500; // milliseconds without sound before a speaker may need waking again

export function withLeadIn(sound, seconds = WAKE) {
  const rate = new DataView(sound).getUint32(24, true);
  const extra = Math.round(rate * seconds) * 2;
  const out = new Uint8Array(sound.byteLength + extra);
  out.set(new Uint8Array(sound, 0, 44));
  out.set(new Uint8Array(sound, 44), 44 + extra);
  const view = new DataView(out.buffer);
  for (let at = 44; at < 44 + extra; at += 2) view.setInt16(at, Math.round(Math.random() * 8 - 4), true);
  view.setUint32(4, out.length - 8, true);
  view.setUint32(40, out.length - 44, true);
  return out.buffer;
}

function paint() {
  for (const button of document.querySelectorAll('.speak')) show(button);
}

function show(button) {
  const mode = playing?.key === button.dataset.says ? playing.mode : 'off';
  button.textContent = ICON[mode];
  const label = mode === 'off' ? button.dataset.label : 'Stop reading';
  button.setAttribute('aria-label', label);
  button.title = label;
}

export function stopSpeaking() {
  playing?.stop();
}

export async function speak(parts) {
  stopSpeaking();
  const stopped = new AbortController();
  const audio = new Audio();
  const mine = { key: key(parts), mode: 'waiting', stop: () => { stopped.abort(); audio.pause(); playing = null; paint(); } };
  playing = mine;
  paint();
  const fetchSound = async (piece) => {
    const res = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(piece), signal: stopped.signal });
    if (!res.ok) throw new Error((await res.json()).error);
    return res.arrayBuffer();
  };
  try {
    const all = parts.flatMap(pieces);
    let quietSince = -Infinity;
    let next = all.length && fetchSound(all[0]);
    for (let i = 0; i < all.length; i++) {
      const sound = await next;
      next = i + 1 < all.length ? fetchSound(all[i + 1]) : null;
      next?.catch(() => {}); // reported when its turn comes
      if (stopped.signal.aborted) return;
      const src = URL.createObjectURL(new Blob([performance.now() - quietSince > DOZE ? withLeadIn(sound) : sound], { type: 'audio/wav' }));
      audio.src = src;
      await new Promise((done, fail) => {
        audio.onended = done;
        audio.onerror = () => fail(new Error('That sound would not play.'));
        stopped.signal.addEventListener('abort', done);
        audio.play().then(() => { if (playing === mine && mine.mode !== 'on') { mine.mode = 'on'; paint(); } }, fail);
      });
      quietSince = performance.now();
      URL.revokeObjectURL(src);
      if (stopped.signal.aborted) return;
    }
    mine.stop();
  } catch (e) {
    if (stopped.signal.aborted) return;
    mine.stop();
    trouble(e.message);
  }
}

function trouble(words) {
  const box = document.getElementById('speech-trouble');
  box.textContent = words;
  box.hidden = false;
  setTimeout(() => { box.hidden = true; }, 6000);
}

// parts: [{ speaker, text }], read one after the other, each in their own voice.
export function speakButton(parts, label = 'Read this aloud') {
  const button = el('button', { type: 'button', className: 'speak', onclick: () => (playing?.key === button.dataset.says ? stopSpeaking() : speak(parts)) });
  button.dataset.says = key(parts);
  button.dataset.label = label;
  show(button);
  return button;
}
