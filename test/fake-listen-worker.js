// Stands in for the speech-to-text engine: it says how long the sound was, in tenths of a second.
process.on('message', ({ id, cancel, sound }) => {
  if (cancel) return;
  const seconds = Buffer.from(sound, 'base64').length / 32000;
  if (seconds > 50) return process.send({ id, problem: 'no ears' });
  process.send({ id, answer: seconds > 0.2 ? ' [music] old tam waves at the Goose.' : '' });
});
process.on('disconnect', () => process.exit());
