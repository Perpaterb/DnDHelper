// Makes speech in its own process, because it keeps a processor busy for a second or two.
import path from 'node:path';
import { env } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';

// Downloaded once, about 300 MB, then kept here and used without the internet.
env.cacheDir = path.join(import.meta.dirname, '..', '.voices');

let engine;
let queue = Promise.resolve();
const cancelled = new Set();

// 16-bit sound, half the size of what the engine gives.
function wav(samples, rate) {
  const out = Buffer.alloc(44 + samples.length * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + samples.length * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return out;
}

process.on('message', ({ id, cancel, voice, text }) => {
  if (cancel) return cancelled.add(id);
  queue = queue.then(async () => {
    if (cancelled.delete(id)) return;
    try {
      engine ??= await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q4', device: 'cpu' });
      const { audio, sampling_rate: rate } = await engine.generate(text, { voice });
      process.send({ id, answer: wav(audio, rate).toString('base64') });
    } catch (e) {
      engine = undefined;
      process.send({ id, problem: e.message });
    }
  });
});
process.on('disconnect', () => process.exit());
