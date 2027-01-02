// Hands words to the voice worker and remembers recent ones, so replaying is instant.
import path from 'node:path';
import { Helper } from './helper.js';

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
  #said = new Map();
  #size = 0;

  constructor(worker = path.join(import.meta.dirname, 'voice-worker.js')) {
    this.helper = new Helper(worker, 'voice');
  }

  async say(voice, text, signal) {
    const key = `${voice}|${text}`;
    const old = this.#said.get(key);
    if (old) return old;
    const sound = withLeadIn(Buffer.from(await this.helper.ask({ voice, text }, signal), 'base64'));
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
    this.helper.stop();
  }
}
