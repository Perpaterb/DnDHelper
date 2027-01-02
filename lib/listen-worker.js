// Turns speech into text in its own process, because it keeps a processor busy for a second or two.
import path from 'node:path';
import { env, pipeline } from '@huggingface/transformers';

// Downloaded once, about 250 MB, then kept here and used without the internet.
env.cacheDir = path.join(import.meta.dirname, '..', '.voices');

let engine;
let queue = Promise.resolve();
const cancelled = new Set();

process.on('message', ({ id, cancel, sound }) => {
  if (cancel) return cancelled.add(id);
  queue = queue.then(async () => {
    if (cancelled.delete(id)) return;
    try {
      engine ??= await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small.en', { dtype: 'q8', device: 'cpu' });
      const bytes = Buffer.from(sound, 'base64');
      const samples = Float32Array.from({ length: bytes.length >> 1 }, (_, i) => bytes.readInt16LE(i * 2) / 32768);
      const { text } = await engine(samples, { chunk_length_s: 30, stride_length_s: 5 });
      process.send({ id, answer: text });
    } catch (e) {
      engine = undefined;
      process.send({ id, problem: e.message });
    }
  });
});
process.on('disconnect', () => process.exit());
