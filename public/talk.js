// The microphone button: press it, talk, press it again, and the words go in the chat box.
import { el } from './ui.js';
import { stopSpeaking } from './speak.js';

const RATE = 16000;
const LONGEST = 60; // seconds
const LABEL = { off: '🎤 Talk', starting: '🎤 Starting...', on: '⏹ Stop talking', working: '⏳ Writing it down...' };
let mode = 'off';
let recorder = null;
let handlers = null;

// Browsers only lend the microphone to secure pages. This lets our page count as one.
const setUp = () => `The browser is keeping the microphone from this page. To fix it, once: 1. Open a new tab and go to ${navigator.userAgent.includes('Edg/') ? 'edge' : 'chrome'}://flags/#unsafely-treat-insecure-origin-as-secure  2. Type ${location.origin} in the box.  3. Change Disabled to Enabled, and press Relaunch.`;

const WHY = {
  NotAllowedError: 'The microphone is blocked. Press the icon beside the address at the top, allow the microphone, then try again.',
  NotFoundError: 'This device has no microphone that the browser can find.',
  NotReadableError: 'Another program is using the microphone. Close it, then try again.',
};

function become(next) {
  mode = next;
  const button = document.getElementById('talk');
  if (button) show(button);
}

function show(button) {
  button.textContent = LABEL[mode];
  button.disabled = mode === 'starting' || mode === 'working';
  button.setAttribute('aria-pressed', String(mode === 'on'));
}

// Any recording, as the plain sound the story computer wants.
async function plainSound(blob) {
  const context = new OfflineAudioContext(1, 1, RATE); // decoding also changes the rate to this one
  const heard = await context.decodeAudioData(await blob.arrayBuffer());
  const out = new Int16Array(heard.length);
  for (let c = 0; c < heard.numberOfChannels; c++) heard.getChannelData(c).forEach((s, i) => { out[i] += (Math.max(-1, Math.min(1, s)) * 32767) / heard.numberOfChannels; });
  return out;
}

async function writeDown(blob, { words, trouble }) {
  become('working');
  try {
    const res = await fetch('/api/listen', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: await plainSound(blob), signal: AbortSignal.timeout(120_000) });
    const answer = await res.json();
    if (!res.ok) trouble(answer.error);
    else if (!answer.text) trouble('I did not hear anything. Try again, a bit closer to the microphone.');
    else words(answer.text);
  } catch {
    trouble('That did not get through. Try saying it again.');
  }
  become('off');
}

async function begin() {
  const { trouble } = handlers;
  trouble('');
  if (!navigator.mediaDevices) return trouble(setUp());
  stopSpeaking(); // or it would hear the narrator
  become('starting');
  let microphone;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mine = handlers;
    const pieces = [];
    recorder = new MediaRecorder(microphone);
    recorder.ondataavailable = (e) => pieces.push(e.data);
    const limit = setTimeout(finish, LONGEST * 1000);
    recorder.onstop = () => {
      clearTimeout(limit);
      for (const track of microphone.getTracks()) track.stop(); // the light goes off
      writeDown(new Blob(pieces, { type: recorder.mimeType }), mine);
    };
    recorder.start();
    become('on');
  } catch (e) {
    for (const track of microphone?.getTracks() ?? []) track.stop();
    become('off');
    trouble(WHY[e.name] ?? 'The microphone would not start.');
  }
}

function finish() {
  if (recorder?.state === 'recording') recorder.stop();
}

// words(text) is given what was said, and trouble(text) what went wrong.
export function talkButton(on) {
  handlers = on;
  const button = el('button', { type: 'button', id: 'talk', onclick: () => (mode === 'on' ? finish() : begin()) });
  show(button);
  return button;
}
