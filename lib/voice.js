// Hands words to the voice worker and remembers recent ones, so replaying is instant.
import { fork } from 'node:child_process';
import path from 'node:path';

const KEEP = 60 * 1024 * 1024;

// Speakers doze off when nothing is playing, and miss the first words while they wake up. So every
// sound begins with a moment of hiss, far too quiet to hear. Sounds are 16-bit WAVs with a 44 byte header.
const WAKE = 1.2; // seconds
export const leadIn = (sound) => Math.round(sound.readUInt32LE(24) * WAKE) * 2; // bytes

function withLeadIn(sound) {
  const extra = leadIn(sound);
  const hiss = Buffer.alloc(extra);
  for (let at = 0; at < extra; at += 2) hiss.writeInt16LE(Math.round(Math.random() * 8 - 4), at);
  const out = Buffer.concat([sound.subarray(0, 44), hiss, sound.subarray(44)]);
  out.writeUInt32LE(out.length - 8, 4);
  out.writeUInt32LE(out.length - 44, 40);
  return out;
}

export class Speech {
  #worker = null;
  #waiting = new Map();
  #said = new Map();
  #size = 0;
  #next = 1;

  constructor(worker = path.join(import.meta.dirname, 'voice-worker.js')) {
    this.file = worker;
  }

  #start() {
    if (this.#worker) return this.#worker;
    const worker = fork(this.file, { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const gone = () => {
      if (this.#worker !== worker) return;
      this.#worker = null;
      for (const { fail } of this.#waiting.values()) fail(new Error('The voice program stopped.'));
      this.#waiting.clear();
    };
    worker.on('message', ({ id, sound, problem }) => {
      const job = this.#waiting.get(id);
      this.#waiting.delete(id);
      if (problem) job?.fail(new Error(problem));
      else job?.done(Buffer.from(sound, 'base64'));
    });
    worker.on('exit', gone);
    worker.on('error', gone);
    return (this.#worker = worker);
  }

  async say(voice, text, signal) {
    const key = `${voice}|${text}`;
    const old = this.#said.get(key);
    if (old) return old;
    const worker = this.#start();
    const id = this.#next++;
    const sound = withLeadIn(await new Promise((done, fail) => {
      this.#waiting.set(id, { done, fail });
      worker.send({ id, voice, text });
      // Pressed stop: do not bother making the rest.
      signal?.addEventListener('abort', () => {
        if (this.#waiting.delete(id) && worker.connected) worker.send({ id, cancel: true });
        fail(new Error('stopped'));
      });
    }));
    this.#said.set(key, sound);
    this.#size += sound.length;
    for (const [k, v] of this.#said) {
      if (this.#size <= KEEP) break;
      this.#said.delete(k);
      this.#size -= v.length;
    }
    return sound;
  }

  stop() {
    this.#worker?.kill();
  }
}
