// Turns what somebody said into words. The sound is never saved.
import path from 'node:path';
import { Helper } from './helper.js';

export const RATE = 16000; // samples a second, 16-bit, one channel
const QUIET = 0.01; // the loudest moment of a recording with nobody talking

// Whisper does not know our names, so "Sandstorm" and "thistle whisk" are put right. Short names
// are left alone, as "bolt" and "burr" are words too.
export function tidy(words, names) {
  let out = words.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim(); // [BLANK_AUDIO], (laughing)
  for (const name of [...names].sort((a, b) => b.length - a.length)) {
    const letters = name.match(/[\p{L}\p{N}]/gu) ?? [];
    if (letters.length < 6) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${letters.join("[\\s'-]?")}(?![\\p{L}\\p{N}])`, 'giu'), () => name);
  }
  return out;
}

export class Listener {
  constructor(worker = path.join(import.meta.dirname, 'listen-worker.js')) {
    this.helper = new Helper(worker, 'listening');
  }

  async hear(sound, names, signal) {
    let loudest = 0;
    for (let at = 0; at + 1 < sound.length; at += 2) loudest = Math.max(loudest, Math.abs(sound.readInt16LE(at)));
    // Given silence, Whisper makes something up.
    if (loudest < QUIET * 32768) return '';
    return tidy(await this.helper.ask({ sound: sound.toString('base64') }, signal), names);
  }

  stop() {
    this.helper.stop();
  }
}
