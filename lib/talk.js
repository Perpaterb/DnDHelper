// What the DM writes, turned into what the players see.
export const NARRATOR = 'Narrator';
export const PHASES = ['home', 'exploring', 'talking', 'fight'];

// Plain words for the page and the reading voice: no markdown, and commas for long dashes.
export const plain = (words) => words.replace(/\s*[\u2014]\s*|\s+\u2013\s+/g, ', ').replace(/\*+|^#+ /gm, '').trim();

// "[Old Tam] Hello!" is spoken by Old Tam. Words before the first tag were not meant for the
// players, so they are left out: that is how the DM's own thoughts stay private.
export function spokenParts(raw) {
  const pieces = raw.split(/^[ \t]*\**\[([^\]\n]{1,60})\]\**:?[ \t]*/m);
  const parts = [];
  for (let i = 1; i < pieces.length; i += 2) {
    const text = plain(pieces[i + 1]);
    if (text) parts.push({ speaker: pieces[i].trim(), text });
  }
  return parts;
}

// The same while it is still being written, without half a name tag on the end.
export const partsSoFar = (raw) => spokenParts(raw.replace(/^[ \t]*\**\[[^\]\n]*$/m, ''));

const some = (n, one, many) => `${Math.abs(n)} ${Math.abs(n) === 1 ? one : many}`;
const livesLeft = (n) => (n === 1 ? 'Last life!' : `${n} lives left.`);

// A creature's roll, as the players see it.
export function rollLine({ who, die, add, why, result }) {
  const bonus = add ? ` ${add > 0 ? 'plus' : 'minus'} ${Math.abs(add)} is ${result + add}` : '';
  const special = die !== 20 ? '' : result === 20 ? '. Critical hit!' : result === 1 ? '. Critical fail!' : '';
  return `${who} rolled ${result} on a d${die}${bonus} ${why}${special}`;
}

// What changed, in words, so nobody works it out twice.
export function changeLines({ updates = [], delivered = 0, lostLives = [] }, heroes) {
  const name = (id) => heroes.find((h) => h.id === id)?.name ?? id;
  const lines = updates.flatMap((u) => [
    u.hearts && `${name(u.id)} ${u.hearts < 0 ? 'lost' : 'got back'} ${some(u.hearts, 'heart', 'hearts')}`,
    u.lives && `${name(u.id)} ${u.lives < 0 ? 'lost' : 'got'} ${some(u.lives, 'life', 'lives')}`,
    u.sleepy && `${name(u.id)} is ${u.sleepy < 0 ? 'less' : 'more'} sleepy`,
    u.nap && `${name(u.id)} had a cat nap and woke up fresh`,
    u.addItems?.length && `${name(u.id)} got: ${u.addItems.join(', ')}`,
    u.removeItems?.length && `${name(u.id)} no longer has: ${u.removeItems.join(', ')}`,
  ].filter(Boolean));
  for (const { id, lives, food, farewell } of lostLives) lines.push(!lives ? `${name(id)} has used up the last of nine lives, and goes to the Hall of Heroes. ${farewell}` : `${name(id)} lost a life and popped up somewhere safe with full hearts. ${livesLeft(lives)}${food ? ` Dropped ${food} food.` : ''}`);
  if (delivered) lines.push(`You put ${some(delivered, 'piece', 'pieces')} of food on the Food Stone`);
  return lines;
}
