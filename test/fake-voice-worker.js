// Stands in for the speech engine: a second of quiet sound, and a note of what was asked for.
import fs from 'node:fs';

process.on('message', ({ id, cancel, voice, text }) => {
  if (cancel) return;
  fs.appendFileSync(process.env.DND_SPOKEN, `${JSON.stringify({ voice, text })}\n`);
  if (text.includes('BROKEN')) return process.send({ id, problem: 'no voice' });
  const samples = 24000;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + samples * 2, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  process.send({ id, answer: wav.toString('base64') });
});
process.on('disconnect', () => process.exit());
