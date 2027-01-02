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

const SPEECH = '(says?|said|asks?|asked|repl(y|ies|ied)|shouts?|shouted|whispers?|whispered|cries|cried|adds?|added|mutters?|muttered|announces?|announced)';

// For anyone only listening: the narrator says who is about to talk, unless that is already clear.
export function introduce(parts) {
  return parts.flatMap((part, i) => {
    const { speaker, text } = part;
    const before = parts[i - 1];
    if (speaker === 'Narrator' || before?.speaker === speaker) return [part];
    const lead = before?.speaker === 'Narrator' ? before.text.trim().split(/(?<=[.!?])\s+/).at(-1) : '';
    const name = speaker.split(' ')[0].replace(/[^\p{L}\p{N}]/gu, '.');
    // "Then Burr whispers.", but not "You asked Burr about lunch."
    if (lead.endsWith(':') || new RegExp(`\\b${name}(\\s+[\\w']+){0,4}\\s+${SPEECH}\\b`, 'i').test(lead)) return [part];
    const first = /^[^.!?]*[.!?]*/.exec(text.trim())[0];
    let how = 'says';
    if (first.includes('?')) how = 'asks';
    else if (first.endsWith('!') && /\b\p{Lu}{3,}\b/u.test(first)) how = 'shouts';
    else if (before && before.speaker !== 'Narrator') how = 'replies';
    return [{ speaker: 'Narrator', text: `${speaker} ${how}:` }, part];
  });
}

// Every sound comes with a quiet moment in front, to wake a speaker that has dozed off.
// Straight after another sound it would only be a gap, so it is cut out (from after the 44 byte header).
const DOZE = 500; // milliseconds without sound before a speaker may need waking again

function withoutLeadIn({ sound, lead }) {
  const out = new Uint8Array(sound.byteLength - lead);
  out.set(new Uint8Array(sound, 0, 44));
  out.set(new Uint8Array(sound, 44 + lead), 44);
  const view = new DataView(out.buffer);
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
    return { sound: await res.arrayBuffer(), lead: Number(res.headers.get('X-Lead-In')) };
  };
  try {
    const all = parts.flatMap(pieces);
    let quietSince = -Infinity;
    // Two are made ahead, because "Burr says" is over before a long answer can be made.
    const making = [];
    const make = (i) => {
      if (i >= all.length || making[i]) return;
      making[i] = fetchSound(all[i]);
      making[i].catch(() => {}); // reported when its turn comes
    };
    make(0);
    for (let i = 0; i < all.length; i++) {
      const made = await making[i];
      making[i] = true; // played, so its sound need not be kept
      make(i + 1);
      make(i + 2);
      if (stopped.signal.aborted) return;
      const src = URL.createObjectURL(new Blob([performance.now() - quietSince > DOZE ? made.sound : withoutLeadIn(made)], { type: 'audio/wav' }));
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
  const said = introduce(parts);
  const button = el('button', { type: 'button', className: 'speak', onclick: () => (playing?.key === button.dataset.says ? stopSpeaking() : speak(said)) });
  button.dataset.says = key(said);
  button.dataset.label = label;
  show(button);
  return button;
}
