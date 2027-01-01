// The voices people can choose from. The best sounding come first, as new characters take the
// first one nobody else is using.
export const VOICES = [
  ['bf_emma', 'Emma, British woman'], ['bm_george', 'George, British man'], ['af_bella', 'Bella, American woman'], ['bm_fable', 'Fable, British man'],
  ['bf_isabella', 'Isabella, British woman'], ['am_fenrir', 'Fenrir, American man'], ['af_nicole', 'Nicole, American woman, whispery'], ['am_puck', 'Puck, American man'],
  ['bf_lily', 'Lily, British woman'], ['bm_lewis', 'Lewis, British man'], ['af_heart', 'Heart, American woman'], ['am_michael', 'Michael, American man'],
  ['bf_alice', 'Alice, British woman'], ['bm_daniel', 'Daniel, British man'], ['af_aoede', 'Aoede, American woman'], ['am_santa', 'Santa, American man'],
  ['af_kore', 'Kore, American woman'], ['am_onyx', 'Onyx, American man'], ['af_sarah', 'Sarah, American woman'], ['am_echo', 'Echo, American man'],
  ['af_nova', 'Nova, American woman'], ['am_eric', 'Eric, American man'], ['af_sky', 'Sky, American woman'], ['am_liam', 'Liam, American man'],
  ['af_alloy', 'Alloy, American woman'], ['am_adam', 'Adam, American man'], ['af_jessica', 'Jessica, American woman'], ['af_river', 'River, American woman'],
].map(([id, name]) => ({ id, name }));

export const isVoice = (id) => VOICES.some((v) => v.id === id);

// The first voice nobody has, or the least used once they have all gone.
export function spareVoice(used) {
  const count = (id) => used.filter((u) => u === id).length;
  return VOICES.reduce((best, v) => (count(v.id) < count(best.id) ? v : best)).id;
}
